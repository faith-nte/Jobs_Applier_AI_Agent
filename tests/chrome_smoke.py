"""Run with the project Python on Ubuntu. All job pages are fulfilled offline."""

from pathlib import Path

from playwright.sync_api import sync_playwright

code = Path("chrome-scan/scan.js").read_text()
with sync_playwright() as p:
    browser = p.chromium.launch(channel="chrome", chromium_sandbox=True)
    tab = browser.new_page()
    html = """
    <div class="job-card-container"><a href="/jobs/view/1234567890/?trk=abc"><strong>AI Engineer</strong></a>
    <a href="/jobs/view/ai-engineer-1234567890/">AI Engineer</a></div>
    <div class="job-card-container"><a href="/jobs/view/3456789012/">Engineer</a><span>Applied</span></div>
    <a href="https://example.org/jobs/view/3333333333/">Untrusted</a>
    <a href="/gb/en/search-jobs-in-London/Architect-ABCDEF0123456789AB/">Architect</a>
    """
    tab.route("**/*", lambda route: route.fulfill(content_type="text/html", body=html))

    def scan(url):
        tab.goto(url)
        return tab.evaluate("() => {" + code + ";return scanJobs()}")

    result = scan("https://www.linkedin.com/jobs/search-results/?f_AL=true&f_TPR=r86400")
    assert len(result["jobs"]) == 2
    assert result["jobs"][0]["url"] == "https://www.linkedin.com/jobs/view/1234567890/"
    assert result["jobs"][1]["applied"]
    assert len(scan("https://www.jobserve.com/gb/en/JobListing.aspx")["jobs"]) == 1
    assert "error" in scan("https://example.org/jobs/search/")
    print("Offline scan passed for LinkedIn, JobServe and unsupported tabs")
    browser.close()
