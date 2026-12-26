"""Local JobServe saved-search workflow using AIHawk's job store."""
import argparse
import csv
import json
import os
import re
from contextlib import closing
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from aihawk.database import Job
from aihawk.store import Store

HOME = Path(__file__).resolve().parents[2] / ".aihawk"
HOST = "https://www.jobserve.com"
BLOCK = {"submitted", "unconfirmed"}


def reference(url):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "www.jobserve.com":
        return None
    match = re.fullmatch(r"/gb/en/search-jobs-in-[^/]+/[^/]+-([0-9a-f]{18})/?", parsed.path, re.I)
    return match[1].upper() if match else None


def save(store, url, title, status="new"):
    ref = reference(url)
    if not ref:
        raise ValueError("Unrecognised JobServe listing")
    key = "jobserve-" + ref
    store.add(Job(key, "", title, "", url, url, ""))
    item = store.get(key)
    if not item:
        raise ValueError("Possible duplicate under a different reference")
    if status in BLOCK and item.status != "submitted":
        store.set_status(key, status)
    return store.get(key).status


def migrate(store, path):
    with path.open(encoding="utf-8-sig", newline="") as source:
        for row in csv.DictReader(source):
            if row["Status"] not in {"confirmed", "uncertain", "unclear", "submitted", "unconfirmed"}:
                continue
            if reference(row["URL"]) != row["Reference"]:
                raise ValueError("History reference mismatch")
            status = "submitted" if row["Status"] == "confirmed" else "unconfirmed"
            save(store, row["URL"], row["URL"].rstrip("/").split("/")[-1][:-19].replace("-", " "), status)


def scan(page, search):
    if not re.fullmatch(r"https://www\.jobserve\.com/gb/en/JobListing\.aspx\?shid=[A-Fa-f0-9]+", search):
        raise ValueError("Expected a JobServe Classic View saved search")
    page.goto(search, wait_until="domcontentloaded")
    links = page.locator('a[href*="/search-jobs-in-" i]')
    while not links.count():
        print("Waiting for saved results. Check Chrome for verification.", flush=True)
        page.wait_for_timeout(12000)
    if page.url != search:
        raise ValueError("Saved search redirected. Check JobServe in Chrome.")
    results = {}
    for url, title in links.evaluate_all("links => links.map(a => [a.href, a.innerText.trim()])"):
        ref = reference(url)
        if ref and title:
            results.setdefault(ref, (url, title))
    if not results:
        raise ValueError("No recognised JobServe roles")
    return results


def open_form(listing, ref, stored_cv):
    if reference(listing.url) != ref or listing.locator("input[type=file]").count():
        raise ValueError("Unexpected listing")
    with listing.expect_popup(timeout=12000) as popup:
        listing.locator("a.buttonjs:visible").filter(
            has_text=re.compile(r"^\s*Apply\s*$", re.I)).first.click(timeout=8000)
    form = popup.value
    form.wait_for_load_state()
    form.bring_to_front()
    if urlparse(form.url).path.lower().endswith("/verifyhuman"):
        print("Complete verification in Chrome.", flush=True)
        form.wait_for_url(lambda u: not urlparse(u).path.lower().endswith("/verifyhuman"), timeout=0)
    parsed = urlparse(form.url)
    if (parsed.scheme != "https" or parsed.netloc != "www.jobserve.com"
            or parsed.path != "/gb/en/FastTrackJobApplication.aspx"
            or parse_qs(parsed.query).get("jobid") != [ref]):
        raise ValueError("Cannot verify the application destination")
    selected = form.locator("select option:checked").all_text_contents()
    if not stored_cv or not any(name.strip().startswith(stored_cv + " [") for name in selected):
        raise ValueError("Check sign-in and stored CV in Chrome")
    if not any(value.strip() for value in form.locator("textarea").evaluate_all("els=>els.map(e=>e.value)")):
        raise ValueError("Check the prefilled letter in Chrome")
    print("Verified the application ID, stored CV selection and presence of a letter.")


def main():
    from playwright.sync_api import sync_playwright
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["history", "scan", "review"])
    parser.add_argument("job", nargs="?")
    args = parser.parse_args()
    settings = json.loads((HOME / "local.json").read_text())
    cv = (HOME / settings["cv"]).resolve(strict=True)
    if cv.read_bytes()[:5] != b"%PDF-":
        raise ValueError("Expected a PDF")
    with closing(Store(HOME / "data/jobs.db")) as store:
        migrate(store, HOME / settings["history"])
        print("Tracked submissions:", len(store.with_status("submitted")))
        if args.mode == "history":
            return
        with sync_playwright() as p:
            browser = p.chromium.launch_persistent_context(str(HOME / "chrome"), channel="chrome",
                                                           chromium_sandbox=True, headless=False)
            page = browser.pages[0] if browser.pages else browser.new_page()
            results = scan(page, settings["search"])
            rows = []
            for ref, (url, title) in results.items():
                status = save(store, url, title)
                rows.append([ref, "'" + title if title.lstrip().startswith(("+","-","=","@")) else title, status, url])
            with (HOME / "jobs.csv").open("w", newline="", encoding="utf-8-sig") as out:
                writer = csv.writer(out)
                writer.writerow(["Reference", "Role", "Status", "URL"])
                writer.writerows(rows)
            print(len(rows), "roles,", sum(row[2] in BLOCK for row in rows), "blocked")
            if args.mode == "review":
                for ref, title, status, url in rows:
                    if status in BLOCK or (args.job and ref != args.job):
                        continue
                    print(ref, title)
                    action = input("Enter to open, s to skip, q to quit: ")
                    if action == "q":
                        break
                    if action:
                        continue
                    listing = browser.new_page()
                    listing.goto(url)
                    if reference(listing.url) != ref:
                        raise ValueError("Listing changed")
                    if input("Type FORM to open the application, or Enter to skip: ") != "FORM":
                        listing.close()
                        continue
                    store.set_status("jobserve-" + ref, "unconfirmed")
                    try:
                        open_form(listing, ref, settings.get("stored_cv"))
                    except Exception as error:
                        print("Manual review needed:", type(error).__name__)
                    print("Check the stored JobServe CV and letter. Submit manually in Chrome only for this job.")
                    answer = input("Type RECEIVED for a receipt, SKIP if untouched, otherwise mark uncertain: ")
                    state = {"RECEIVED": "submitted", "SKIP": "new"}.get(answer, "unconfirmed")
                    store.set_status("jobserve-" + ref, state)
                    if args.job:
                        break
                if args.job and args.job not in results:
                    print("Reference absent from saved search.")
                elif args.job and store.get("jobserve-" + args.job).status in BLOCK:
                    print("Tracked status:", store.get("jobserve-" + args.job).status)
            browser.close()


if __name__ == "__main__":
    main()
