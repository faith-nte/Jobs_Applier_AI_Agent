// Chrome injects this function into the isolated world of the current tab only.
async function scanJobs() {
  const { hostname, pathname, protocol } = location;
  const linkedin = ["www.linkedin.com", "linkedin.com"].includes(hostname)
    && /^\/jobs\/(search|search-results|collections)(\/|$)/i.test(pathname);
  const jobserve = ["www.jobserve.com", "jobserve.com"].includes(hostname)
    && /^\/gb\/en\/Job(Listing|Search)\.aspx$/i.test(pathname);
  if (protocol !== "https:" || !(linkedin || jobserve)) {
    return {error: "Open a LinkedIn Jobs search or a JobServe UK results page first."};
  }

  const jobs = new Map();
  const cards = '[data-occludable-job-id], [data-job-id], [data-job-posting-id], .job-card-container, .base-card, li.jobs-search-results__list-item, [data-view-name*="job-card"], [data-view-name="job-search-job-card"]';
  const links = 'a[href*="/jobs/view/"], a[href*="currentJobId=" i], a[href*="jobPostingId=" i]';
  const selector = linkedin ? links + ", " + cards : 'a[href*="/search-jobs-in-" i]';
  const cleanId = value => /^[0-9]{6,16}$/.test(value || "") ? value : null;
  const initial = location.href;

  function collect() {
    const roots = [document];
    let pane = null;
    for (const root of roots) {
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) roots.push(el.shadowRoot);
      }
      for (const node of root.querySelectorAll(selector)) {
        if (!node.getClientRects().length) continue;
        const card = node.closest(cards) || node.closest("li, article") || node;
        const anchor = node.matches("a[href]") ? node : node.querySelector(links);
        let id, url;
        if (anchor) {
          const link = new URL(anchor.href);
          if (link.protocol !== "https:" || ![hostname, "www." + hostname.replace(/^www\./, "")].includes(link.hostname)) continue;
          if (!linkedin) {
            id = link.pathname.match(/^\/gb\/en\/search-jobs-in-[^/]+\/[^/]+-([a-f0-9]{18})\/?$/i)?.[1]?.toUpperCase();
            url = "https://www.jobserve.com" + link.pathname;
          } else if (link.pathname.startsWith("/jobs/")) {
            id = link.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?$/)?.[1]
              || cleanId(link.searchParams.get("currentJobId")) || cleanId(link.searchParams.get("jobPostingId"));
          }
        }
        if (linkedin) {
          const attr = ["data-occludable-job-id","data-job-id","data-job-posting-id"]
            .map(name => cleanId(card.getAttribute(name))).find(Boolean);
          if (id && attr && attr !== id) continue;
          id = id || attr;
          if (id) url = "https://www.linkedin.com/jobs/view/" + id + "/";
        }
        if (!id) continue;
        const heading = card.querySelector(".job-card-list__title, .base-search-card__title, h3, [role=heading], strong");
        const title = (heading?.innerText || anchor?.innerText || anchor?.getAttribute("aria-label") || card.innerText || "")
          .trim().split("\n")[0].trim().slice(0, 180);
        if (!title) continue;
        const applied = linkedin && [card, ...card.querySelectorAll("span, li, time, small, footer, div")]
          .some(el => /^Applied(?:\s+\d+\s*\w+\s+ago)?$/i.test(el.innerText?.trim() || ""));
        const prior = jobs.get(id);
        jobs.set(id, {url, title: prior?.title || title, applied: applied || Boolean(prior?.applied)});
        if (jobs.size >= 200) return pane;
        if (linkedin && !pane) {
          for (let parent = card.parentElement; parent; parent = parent.parentElement) {
            if (parent.scrollHeight > parent.clientHeight + 10 && parent.clientHeight > 100
                && /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY)
                && parent.querySelectorAll(selector).length > 1) {
              pane = parent;
              break;
            }
          }
        }
      }
    }
    return pane;
  }

  const pane = collect();
  if (pane) {
    const start = pane.scrollTop;
    try {
      for (let i = 0; i < 24 && jobs.size < 200 && pane.isConnected && location.href === initial; i++) {
        const y = Math.min(i * Math.floor(pane.clientHeight * 0.8), pane.scrollHeight - pane.clientHeight);
        pane.scrollTop = y;
        await new Promise(resolve => setTimeout(resolve, 320));
        collect();
        if (pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 1) break;
      }
    } finally {
      pane.scrollTop = start;
    }
  }
  if (location.href !== initial) return {error: "Search changed. Scan again on the results page."};
  return {source: linkedin ? "linkedin" : "jobserve", jobs: [...jobs.values()]};
}
