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
    html = """
    <a href="/jobs/view/1234567890/">Selected role</a>
    <div id="results" style="height:180px;overflow-y:auto">
      <article data-occludable-job-id="1234567890"><h3>Selected role</h3></article>
      <article data-job-id="1234567891"><h3>Second role</h3></article>
      <a href="/jobs/search-results/?currentJobId=1234567892">Third role</a>
      <div style="height:500px"></div>
    </div>
    <script>
    const panel = document.querySelector('#results');
    panel.addEventListener('scroll', () => {
      if (panel.scrollTop > 0) {
        panel.innerHTML = '<div style="height:600px"><div data-job-posting-id="1234567893">Fourth role</div></div>';
      }
    });
    </script>
    """
    roles = scan("https://www.linkedin.com/jobs/search-results/?currentJobId=1234567890")["jobs"]
    assert len(roles) == 4 and roles[-1]["title"] == "Fourth role"
    assert tab.locator("#results").evaluate("e=>e.scrollTop") == 0
    print("One direct link plus three additional cards passed, including virtual scrolling")
    html = """
    <a href="/jobs/view/1234567890/">Share negative feedback</a>
    <div data-view-name="job-card" componentkey="jobCard-1234567891"><h3>AI Engineer</h3></div>
    <div data-entity-urn="urn:li:jobPosting:1234567892"><strong>AI Analyst</strong></div>
    <iframe srcdoc="<a href='https://www.linkedin.com/jobs/view/1234567893/'>AI Architect</a>"></iframe>
    <div data-jobid="1234567894">Security Engineer</div>
    """
    result = scan("https://www.linkedin.com/jobs/search-results/?currentJobId=1234567890&f_AL=true&f_TPR=r86400")
    assert len(result["jobs"]) == 4, result
    assert result["diagnostics"]["classic"].endswith("/jobs/search/?f_AL=true&f_TPR=r86400")
    assert all("feedback" not in role["title"] for role in result["jobs"])
    print("Metadata, frame, feedback exclusion and filter preservation passed")
    collector = Path("chrome-scan/browse.js").read_text()
    html = '<div class="jobs-details"><h1>Platform Engineer</h1></div>'
    tab.goto("https://www.linkedin.com/jobs/search-results/?currentJobId=1234567890")
    tab.evaluate(collector + ";window.testBrowse = browseJobs;void 0")
    assert tab.evaluate("testBrowse('start')")
    tab.wait_for_function("aihawkCollector.jobs.size === 1")
    tab.evaluate("""() => {
        history.replaceState({}, "", "?currentJobId=1234567891");
        document.querySelector("h1").textContent = "AI Engineer";
    }""")
    tab.wait_for_function("aihawkCollector.jobs.size === 2")
    captured = tab.evaluate("testBrowse('finish')")
    assert [job["title"] for job in captured["jobs"]] == ["Platform Engineer", "AI Engineer"]
    assert not tab.evaluate("testBrowse('status')")
    print("Two selections without job links passed")
    browser.close()
