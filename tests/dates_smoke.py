"""Manual scans and the date filter on offline sample HTML only."""

from pathlib import Path

from playwright.sync_api import sync_playwright


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", chromium_sandbox=True)
        page = browser.new_page()
        html = """
        <div class="job-card-container">
          <a href="/jobs/view/1234567890/">AI Engineer</a><span>Easy Apply</span><time datetime="2026-12-27">Today</time></div>
        <div class="job-card-container">
          <a href="/jobs/view/1234567891/">Data Engineer</a><span>Reposted 3 hours ago</span></div>
        <div class="job-card-container">
          <a href="/jobs/view/1234567892/">AI Solutions Architect</a><small>6 hours ago</small></div>
        <div class="job-card-container">
          <a href="/jobs/view/1234567893/">Engineer</a><small>Applied 3 hours ago</small></div>
        <ul><li class="job_seen_beacon"><h2><a href="/viewjob?jk=abcdef0123456789">AI Consultant</a></h2>
        <span class="date">Posted today</span></li></ul>
        <table><tr><td><a href="/gb/en/search-jobs-in-UK/Developer-ABCDEF0123456789AB/">Developer</a></td>
        <td>Posted: 27 Dec 2026</td></tr></table>
        """
        page.route("**/*", lambda route: route.fulfill(content_type="text/html", body=html))
        code = Path("chrome-scan/posting.js").read_text() + Path("chrome-scan/scan.js").read_text()

        def scan(url):
            page.goto("https://" + url)
            return page.evaluate("()=>{" + code + ";return scanJobs()}")["jobs"]

        rows = scan("www.linkedin.com/jobs/search/")
        assert [row["easyApply"] for row in rows] == [True, False, False, False], rows
        assert [x["posting"] for x in rows] == ["2026-12-27", "Reposted", "6 hours ago", ""], rows
        original = html
        html = """
        <nav><button>Easy Apply</button></nav>
        <div class="job-card-container">
          <a href="/jobs/view/1234567890/">Engineer</a><button aria-label="Easy Apply to Engineer at Example">Apply now</button>
        </div>
        <div class="job-card-container">
          <a href="/jobs/view/1234567891/">Consultant</a><button>Apply on company site</button>
        </div>
        <div class="job-card-container">
          <a href="/jobs/view/1234567892/">AI Engineer</a><span>Easy Apply is not available</span>
        </div>
        """
        roles = scan("www.linkedin.com/jobs/search/?f_AL=true")
        assert [r["easyApply"] for r in roles] == [True, False, False]
        assert roles[1]["external"]
        html = original
        assert scan("uk.indeed.com/jobs?q=AI")[0]["posting"] == "Posted today"
        assert scan("www.jobserve.com/gb/en/JobListing.aspx")[0]["posting"].endswith("27 Dec 2026")
        base = Path("chrome-scan")
        saved = (base / "saved.html").read_text()
        page.set_content(saved.replace('<script src="saved.js"></script>', ""))
        page.evaluate("""() => {
          const now = new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/London"}).format(new Date());
          const roles = [now, "2020-01-01", null].map((posted, index) => ({
             posted,source:"linkedin",title:"Role "+index,id:"linkedin-123456789"+index,
             url:"https://www.linkedin.com/jobs/view/123456789"+index+"/"
          }));
          window.chrome.runtime={sendNativeMessage: async (_host,request) => {
            if(request.action==="mark-applied") return {ok:true,marked:true};
            return {ok:true,roles,total:roles.length};
          }};
        }""")
        page.add_script_tag(content=(base / "saved.js").read_text())
        assert page.locator("section article").count() == 1
        assert page.locator("section a").first.inner_text().startswith("Role 0")
        page.select_option("#age", "unknown")
        assert page.locator("section a").first.inner_text().startswith("Role 2")
        page.select_option("#age", "all")
        assert page.locator("section a").count() == 3
        page.select_option("#age", "today")
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button", name="Mark applied").click(timeout=1800)
        page.locator("article").first.wait_for(state="detached", timeout=1800)
        print("Saved tab: today, archive, missing date and manual tracking passed")
        browser.close()
        print("Posting evidence verified across three offline boards")


if __name__ == "__main__":
    run()
