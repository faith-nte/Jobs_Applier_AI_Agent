"""Linux integration test. Use a temporary host, dummy CV and intercepted job pages only."""

import ast
import json
import os
import shlex
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

extension = Path("chrome-scan").resolve()
fixture = next(
    ast.literal_eval(expr.value)
    for expr in ast.parse(Path("tests/easy_smoke.py").read_text()).body
    if isinstance(expr, ast.Assign) and expr.targets[0].id == "fixture"
)
origin = "https://www.linkedin.com/jobs/view/1234567890/"
with TemporaryDirectory() as folder, sync_playwright() as p:
    root = Path(folder)
    (root / "data").mkdir()
    (root / "local.json").write_text('{"cv":"resume.pdf"}')
    (root / "resume.pdf").write_bytes(b"%PDF-" + b"0" * 500000)
    (root / "approved.json").write_text(
        json.dumps({"first name": "Test", "last name": "No override", "notice period": "1 month", "willing to commute?": "Yes"})
    )
    host = root / "receiver"
    script = """from pathlib import Path
import sys
from aihawk import chrome_scan as receiver
from aihawk import easy_apply
home=Path(sys.argv[1])
receiver.HOME=home
with receiver.closing(receiver.Store(home/"data/jobs.db")) as store:
    if not store.get("linkedin-1234567890"):
        receiver.ingest(store,{"source":"linkedin","jobs":[{"title":"AI Developer","url":"https://www.linkedin.com/jobs/view/1234567890/","posting":"Today","easyApply":True}]})
original=easy_apply.handle
easy_apply.handle=lambda store, request: original(store, request, home)
receiver.main()
"""
    host.write_text("#!/bin/sh\nexec " + shlex.join([sys.executable, "-I", "-c", script, folder]) + "\n")
    host.chmod(0o700)
    config = json.loads((Path.home() / ".config/google-chrome/NativeMessagingHosts/local.aihawk.scan.json").read_text())
    config["path"] = str(host)
    for path in [root / "chromium/NativeMessagingHosts", root / "profile/NativeMessagingHosts"]:
        path.mkdir(parents=True, exist_ok=True)
        (path / "local.aihawk.scan.json").write_text(json.dumps(config))

    chrome = next((Path.home() / ".cache/ms-playwright").glob("chromium-*/chrome-linux*/chrome"))
    with p.chromium.launch_persistent_context(
        str(root / "profile"),
        executable_path=str(chrome),
        headless=True,
        chromium_sandbox=True,
        env={**os.environ, "HOME": folder, "XDG_CONFIG_HOME": folder},
        args=["--disable-extensions-except=" + str(extension), "--load-extension=" + str(extension)],
    ) as ctx:
        ctx.route(
            "**/*",
            lambda r: (
                r.fulfill(content_type="text/html", body=fixture)
                if r.request.url.startswith("https://www.linkedin.com/")
                else r.continue_()
                if r.request.url.startswith("chrome-extension://")
                else r.abort()
            ),
        )
        worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker", timeout=6000)
        assert worker.url.startswith(config["allowed_origins"][0])
        tracker = ctx.new_page()
        tracker.set_default_timeout(4500)
        base = config["allowed_origins"][0]
        tracker.goto(base + "saved.html", timeout=4000)
        role = tracker.locator("section a")
        role.first.wait_for()
        assert role.count() == 1
        with tracker.expect_popup(timeout=3800) as listing:
            role.first.click()
        role.first.wait_for(state="detached")
        assert "0 total" in tracker.locator("p").inner_text()
        listing.value.close()
        tracker.reload()
        tracker.get_by_text("0 total", exact=False).wait_for()
        tracker.goto(base + "saved.html#history")
        tracker.get_by_text("Applied by click", exact=False).wait_for()
        tracker.get_by_text("Restore", exact=True).click()
        tracker.locator("article").first.wait_for(state="detached")
        tracker.goto(base + "saved.html", timeout=4000)
        role.first.wait_for()
        assert role.count() == 1
        print("Queue count, application tab, persistence, Applied by click view and restore passed")
        popup = ctx.new_page()
        popup.goto(base + "popup.html")
        response = popup.evaluate("""async () => chrome.runtime.sendMessage({
           action:"open-job",id:"linkedin-1234567890"
        })""")
        assert response["ok"] and response["status"] == "applied"
        popup.close()
        tracker.reload()
        tracker.get_by_text("0 total", exact=False).wait_for()
        print("Popup worker archived the same job after restoration")
        tracker.close()
        page = ctx.new_page()
        page.goto(origin)
        page.set_default_timeout(6000)

        def history():
            return worker.evaluate("async()=>await chrome.runtime.sendNativeMessage('local.aihawk.scan',{action:'history'})")

        assert history()["total"] == 1 and history()["roles"][0]["byClick"]
        # The helper's closed shadow root is intentionally inaccessible to the page.
        page.locator("aside").wait_for()
        page.wait_for_timeout(1200)
        page.get_by_role("button", name="Submit application").focus()
        page.keyboard.press("Tab")
        page.keyboard.press("Tab")
        assert page.evaluate('document.activeElement.tagName === "ASIDE"')
        page.keyboard.press("Enter")
        page.wait_for_function("document.querySelector('[name=resume]').files.length===1")
        assert page.locator("input").nth(0).input_value() == "Test"
        assert page.locator("input").nth(1).input_value() == "Existing"
        assert page.locator("input").nth(2).input_value() == ""
        assert page.locator("select").input_value() == "1 month"
        assert page.locator("input[type=radio]").is_checked()
        assert page.locator("[name=resume]").evaluate("e=>e.files[0].size") == 500005
        assert page.locator("[name=letter]").evaluate("e=>e.files.length") == 0
        assert history()["total"] == 1 and history()["roles"][0]["byClick"]
        print("Real extension and local host: test fields and multi-part CV passed")
        page.get_by_role("button", name="Submit application").click()
        assert history()["total"] == 1 and history()["roles"][0]["byClick"]
        page.locator("[role=dialog]").evaluate("e=>e.innerHTML = '<h2>Application sent to Sample.</h2>'")
        page.wait_for_timeout(1300)
        result = history()
        assert result["total"] == 1 and result["roles"][0]["url"] == origin
        assert not result["roles"][0].get("byClick")
        assert result["roles"][0]["date"] and result["roles"][0]["company"] == "Sample"
        page.reload()
        page.locator("aside").wait_for()
        page.wait_for_timeout(1100)
        page.get_by_role("button", name="Submit application").focus()
        page.keyboard.press("Tab")
        assert page.evaluate('document.activeElement.tagName === "ASIDE"')
        page.keyboard.press("Tab")
        assert page.evaluate('document.activeElement.tagName !== "ASIDE"')
        assert page.get_by_role("button", name="Fill approved fields").count() == 0
        print("Receipt, database, reload and duplicate check passed")
