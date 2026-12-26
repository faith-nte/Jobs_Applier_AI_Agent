// Chrome injects this function into the isolated world of the current tab only.
function scanJobs() {
  const { hostname, pathname, protocol } = location;
  const linkedin = ["www.linkedin.com", "linkedin.com"].includes(hostname)
    && /^\/jobs\/(search|search-results|collections)(\/|$)/i.test(pathname);
  const jobserve = ["www.jobserve.com", "jobserve.com"].includes(hostname)
    && /^\/gb\/en\/Job(Listing|Search)\.aspx$/i.test(pathname);
  if (protocol !== "https:" || !(linkedin || jobserve)) {
    return {error: "Open a LinkedIn Jobs search or a JobServe UK results page first."};
  }

  const jobs = new Map();
  const selector = linkedin ? 'a[href*="/jobs/view/"]' : 'a[href*="/search-jobs-in-" i]';
  for (const anchor of document.querySelectorAll(selector)) {
    if (!anchor.getClientRects().length) continue;
    const link = new URL(anchor.href);
    if (link.protocol !== "https:" || ![hostname, "www." + hostname.replace(/^www\./, "")].includes(link.hostname)) continue;
    const match = linkedin
      ? link.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?$/)
      : link.pathname.match(/^\/gb\/en\/search-jobs-in-[^/]+\/[^/]+-([a-f0-9]{18})\/?$/i);
    if (!match) continue;
    const card = anchor.closest('[data-occludable-job-id], .job-card-container, .base-card, li.jobs-search-results__list-item');
    const heading = anchor.querySelector('strong, [aria-hidden="true"], h3') || card?.querySelector('h3');
    const title = (heading?.innerText || anchor.innerText || anchor.getAttribute("aria-label") || "")
      .trim().split("\n")[0].trim().slice(0, 180);
    if (!title) continue;
    const key = match[1].toUpperCase();
    const applied = linkedin && Boolean(card) && [card, ...card.querySelectorAll("span, li, time, small, footer, div")]
      .some(el => /^Applied(?:\s+\d+\s*\w+\s+ago)?$/i.test(el.innerText.trim()));
    const prior = jobs.get(key);
    jobs.set(key, {
      url: linkedin ? "https://www.linkedin.com/jobs/view/" + key + "/" : "https://www.jobserve.com" + link.pathname,
      title: prior?.title || title,
      applied: applied || Boolean(prior?.applied)
    });
    if (jobs.size >= 200) break;
  }
  return {source: linkedin ? "linkedin" : "jobserve", jobs: [...jobs.values()]};
}
