"""Offline, synthetic Chrome Easy Apply test. The fixture cannot reach a live site."""

from pathlib import Path

from playwright.sync_api import sync_playwright

code = Path("chrome-scan/easy.js").read_text()
fixture = """
<div class="jobs-details">
  <h1><a href="/jobs/view/1234567890/">AI Developer</a></h1>
  <div class="job-details-jobs-unified-top-card__company-name">Sample</div>
</div>
<div role="dialog">
<h2>Apply to Sample</h2>
<label>First name<input type="text"></label>
<label>Last name<input value="Existing"></label>
<label>Unanswered<input></label>
<label>Notice period<select><option value="">Select</option><option>1 month</option></select></label>
<fieldset><legend>Willing to commute?</legend><label><input type="radio" name="travel">Yes</label></fieldset>
<label>Resume<input type="file" name="resume"></label>
<label>Cover letter<input type="file" name="letter"></label>
<textarea>Unchanged letter</textarea>
<button>Submit application</button>
</div>
"""
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", chromium_sandbox=True)
    page = browser.new_page()
    page.route("**/*", lambda route: route.fulfill(content_type="text/html", body=fixture))
    page.goto("https://www.linkedin.com/jobs/view/1234567890/")
    page.evaluate("""() => {
        window.sent = [];
        window.clicks = 0;
        document.querySelector("button").onclick = () => window.clicks++;
        window.chrome.runtime = {id:"offline", sendMessage: async message => {
            if(message.action==="lookup") return {ok:true,blocked:message.ref==="1234567891"};
            if(message.action==="answers") return {ok:true,cv:"resume.pdf",answers:{
                "first name":"Test","last name":"Replacement","notice period":"1 month","willing to commute?":"Yes"}};
            if(message.action==="cv") return {ok:true,chunk:btoa("%PDF-"),size:5,name:"resume.pdf",digest:"test"};
            if(message.action==="confirm") {sent.push(message);return {ok:true};}
        }};
    }""")
    page.add_script_tag(content=code.replace('mode:"closed"', 'mode:"open"'))
    panel = page.locator("aside")
    panel.get_by_text("Fill approved fields").click(timeout=3500)
    panel.get_by_text("Master CV attached", exact=False).wait_for(timeout=3500)
    assert page.locator("input").nth(0).input_value() == "Test"
    assert page.locator("input").nth(1).input_value() == "Existing"
    assert page.locator("input").nth(2).input_value() == ""
    assert page.locator("select").input_value() == "1 month"
    assert page.locator("input[type=radio]").is_checked()
    assert page.locator("[name=letter]").evaluate("el=>el.files.length") == 0
    assert page.locator("[name=resume]").evaluate("el=>el.files[0].name") == "resume.pdf"
    assert page.locator("textarea").input_value() == "Unchanged letter"
    assert page.evaluate("clicks === 0 && sent.length === 0")
    page.get_by_text("Submit application", exact=True).click()
    assert page.evaluate("clicks === 1 && sent.length === 0")
    page.evaluate("""() => {document.querySelector('[role=dialog]').innerHTML='<h2>Application sent to AnotherCo.</h2>'}""")
    page.wait_for_timeout(450)
    assert page.evaluate("sent.length === 0")
    page.evaluate("""() => {document.querySelector('[role=dialog]').innerHTML='<h2>Application sent to Sample.</h2>'}""")
    page.wait_for_function("sent.length === 1", timeout=3500)
    assert page.evaluate("sent[0].ref === '1234567890' && sent[0].company === 'Sample'")
    page.evaluate("""() => {
       history.pushState({}, "", "/jobs/view/1234567891/");
       document.querySelector('h1 a').href = location.href;
       document.querySelector('[role=dialog]').innerHTML = '<h2>Apply to Sample</h2>';
    }""")
    panel.get_by_text("Already applied", exact=False).wait_for(timeout=3500)
    assert panel.locator("#fill").is_hidden()
    assert page.evaluate("sent.length === 1")
    print("Offline Easy Apply: fields, resume, manual submission, confirmation and duplicate guard passed")
    browser.close()
