// Chrome injects this function into the isolated world of the current tab only.
async function scanJobs() {
  const { hostname, pathname, protocol } = location;
  const linkedin = ["www.linkedin.com", "linkedin.com"].includes(hostname)
    && /^\/jobs\/(search|search-results|collections)(\/|$)/i.test(pathname);
  const jobserve = ["www.jobserve.com", "jobserve.com"].includes(hostname)
    && /^\/gb\/en\/Job(Listing|Search)\.aspx$/i.test(pathname);
  const indeed = hostname === "uk.indeed.com" && /^\/jobs\/?$/i.test(pathname);
  if (protocol !== "https:" || !(linkedin || jobserve || indeed)) {
    return {error:"Open a LinkedIn, Indeed UK or JobServe UK search page first."};
  }
  if (indeed) {
    const rows = new Map();
    for (const link of document.querySelectorAll('a[data-jk], a[href*="jk="]')) {
      if (!link.getClientRects().length) continue;
      const href = new URL(link.href);
      if (href.origin !== location.origin) continue;
      const id = link.dataset.jk || href.searchParams.get("jk");
      const card = link.closest(".job_seen_beacon, .cardOutline, [data-testid=job-card], li") || link.closest(".resultContent");
      if (!card || !/^[a-f0-9]{16}$/.test(id || "")) continue;
      const title = (card.querySelector("h2, .jobTitle")?.innerText || link.innerText || "").trim().split("\n")[0];
      if (!title) continue;
      rows.set(id, {url:"https://uk.indeed.com/viewjob?jk="+id,title,
        posting: globalThis.aihawkPosting?.(card), applied:/^Applied$/im.test(card.innerText)});
      if (rows.size >= 200) break;
    }
    return {source:"indeed",jobs:[...rows.values()]};
  }

  const jobs = new Map();
  const cards = '[data-occludable-job-id], [data-job-id], [data-job-posting-id], .job-card-container, .base-card, li.jobs-search-results__list-item, [data-view-name*="job-card"], [data-view-name="job-search-job-card"]';
  const idAttributes = ["data-occludable-job-id","data-job-id","data-job-posting-id","data-jobid", "data-tracking-job-id"];
  const markers = '[data-job-posting-urn], [data-view-name="job-posting-card"], [data-view-name="jobs-search-result"], [data-view-name="job-search-result"], [data-view-name="job-search-card"], [data-view-name="job-listing"], [data-entity-urn*="jobPosting" i], [data-id^="urn:li:jobPosting:" i], [data-id^="urn:li:fsd_jobPosting:" i], [data-tracking-job-id], ' + '[data-jobid], [data-entity-urn*="jobPosting" i], [data-urn*="jobPosting" i], [data-chameleon-result-urn*="jobPosting" i], [componentkey*="job" i], [data-component-key*="job" i], [data-view-tracking-scope*="jobPosting:" i]';
  const jobCards = cards + ", " + markers;
  const links = 'a[href*="/jobs/view/" i], a[href*="currentJobId=" i], a[href*="jobPostingId=" i], a[href*="jobId=" i]';
  const selector = linkedin ? links + ", " + jobCards : 'a[href*="/search-jobs-in-" i]';
  const cleanId = value => /^[0-9]{6,16}$/.test(value || "") ? value : null;
  const initial = location.href;
  const seenCards = new Set();
  const diagnostics = {links:0, cards:0, frames:0, missingTitle:0};
  const headingSelector = ".job-card-list__title, .base-search-card__title, h3, [role=heading], strong, [data-view-name*=job-title]";
  function cardId(el) {
    for (const name of idAttributes) {
      const id = cleanId(el.getAttribute(name));
      if (id) return id;
    }
    for (const name of ["data-job-posting-urn", "data-id", "data-entity-urn", "data-urn", "data-chameleon-result-urn", "componentkey", "data-component-key", "data-view-tracking-scope"]) {
      const value = el.getAttribute(name) || "";
      const ids = [...value.matchAll(/(?:jobposting|job-card|jobcard|job-search-result)[_:= -]+(\d{6,16})\b/ig)];
      if (ids.length === 1) return ids[0][1];
      const jobKey = value.match(/(?:job[-_ ]?(?:posting|card|listing|searchresult)|job-search-job-card)[^0-9]{0,36}(\d{8,16})(?!\d)/i);
      if (jobKey && !/\d{8,16}/.test(value.slice(jobKey.index + jobKey[0].length))) return jobKey[1];
    }
  }
  function jobTitle(card, anchor) {
    const candidates = [card.querySelector(headingSelector), anchor, card];
    for (const el of candidates) {
      if (!el) continue;
      for (const text of [el.innerText, el.getAttribute("aria-label"), el.getAttribute("title")]) {
        for (const line of (text || "").split("\n")) {
          const name = line.trim().replace(/\s+with verification$/i,"").trim();
          if (!name || /^(?:share (?:negative|positive) feedback|dismiss|save|saved|apply|easy apply|applied|viewed|promoted|show more|see more|verified|view job|more options|give feedback)\b/i.test(name)) continue;
          return name.slice(0,180);
        }
      }
    }
  }

  function collect() {
    const roots = [document];
    let pane = null;
    for (const root of roots) {
      if (linkedin) {
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) roots.push(el.shadowRoot);
          if (el.tagName === "IFRAME" && el.contentDocument && !roots.includes(el.contentDocument)) {
            roots.push(el.contentDocument);
          }
        }
        diagnostics.frames = Math.max(diagnostics.frames, root.querySelectorAll("iframe").length);
      }
      for (const node of root.querySelectorAll(selector)) {
        if (!node.getClientRects().length) continue;
        const anchor = node.matches("a[href]") ? node : node.querySelector(links);
        const card = linkedin ? (node.closest(jobCards) || node.closest('li, article, [role=listitem]') || node) : node;
        let id, url;
        if (anchor) {
          const link = new URL(anchor.href);
          if (link.protocol !== "https:" || ![hostname, "www." + hostname.replace(/^www\./, "")].includes(link.hostname)) continue;
          if (!linkedin) {
            id = link.pathname.match(/^\/gb\/en\/search-jobs-in-[^/]+\/[^/]+-([a-f0-9]{18})\/?$/i)?.[1]?.toUpperCase();
            url = "https://www.jobserve.com" + link.pathname;
          } else if (link.pathname.startsWith("/jobs/")) {
            id = link.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?$/)?.[1]
              || cleanId(link.searchParams.get("currentJobId")) || cleanId(link.searchParams.get("jobPostingId"))
              || cleanId(link.searchParams.get("jobId"));
          }
        }
        if (linkedin) {
          if (!seenCards.has(node)) {
            seenCards.add(node);
            if (node.matches(links)) diagnostics.links++;
            if (node.matches(jobCards)) diagnostics.cards++;
          }
          const attr = cardId(card);
          if (id && attr && attr !== id) continue;
          id = id || attr;
          if (id) url = "https://www.linkedin.com/jobs/view/" + id + "/";
        }
        if (!id) continue;
        const title = jobTitle(card, anchor);
        if (!title) {
          diagnostics.missingTitle++;
          continue;
        }
        const applied = linkedin && [card, ...card.querySelectorAll("span, li, time, small, footer, div")]
          .some(el => /^Applied(?:\s+\d+\s*\w+\s+ago)?$/i.test(el.innerText?.trim() || ""));
        const prior = jobs.get(id);
        const container = linkedin ? card : node.closest("tr, article, li, .jobListItem, .jobListRow, [data-job-id]") || node.parentElement;
        const single = container && (linkedin || container.querySelectorAll(selector).length <= 1);
        const posting = single && globalThis.aihawkPosting?.(container);
        const method = linkedin ? globalThis.aihawkMethod?.(card,id) : null;
        const external = Boolean(method?.external || prior?.external);
        const easyApply = !external && Boolean(method?.easyApply || prior?.easyApply);
        jobs.set(id, {url, easyApply, external, posting:posting || prior?.posting || "", title: prior?.title || title, applied: applied || Boolean(prior?.applied)});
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

  // Cards can be rendered as buttons. Only use the selected ID with a matching detail title.
  function selectedJob() {
    const id = cleanId(new URL(location.href).searchParams.get("currentJobId"));
    const heading = document.querySelector(".job-details-jobs-unified-top-card__job-title, .jobs-details h1, h1 a[href*='/jobs/view/']");
    if (!id || !heading) return;
    const target = heading.matches("a") ? heading : heading.querySelector("a");
    if (target && !target.pathname.endsWith("/" + id + "/") && !target.pathname.endsWith("/" + id)) return;
    const title = jobTitle(heading, target);
    if (title && target) {
      const current = heading.closest(".jobs-details, .jobs-search__job-details--container, [data-view-name=job-details]") || heading.parentElement;
      const method = globalThis.aihawkMethod?.(current,id,true);
      const stored = jobs.get(id);
      if (stored) {
        if (method?.external) {stored.external = true;stored.easyApply = false;}
        if (method?.easyApply && !stored.external) stored.easyApply = true;
      } else jobs.set(id, {url:"https://www.linkedin.com/jobs/view/" + id + "/",title,applied:false, ...method});
    }
  }

  let pane = collect();
  if (linkedin && jobs.size <= 1) {
    await new Promise(resolve => setTimeout(resolve, 850));
    pane = collect() || pane;
  }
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
  if (linkedin) selectedJob();
  if (linkedin && pathname.startsWith("/jobs/search-results/")) {
    const classic = new URL("https://www.linkedin.com/jobs/search/");
    for (const [key, value] of new URL(initial).searchParams) {
      if (["keywords","geoId","location","distance","sortBy","start"].includes(key) || key.startsWith("f_")) {
        classic.searchParams.append(key, value);
      }
    }
    diagnostics.classic = classic.href;
  }
  return {diagnostics, source: linkedin ? "linkedin" : "jobserve", jobs: [...jobs.values()]};
}
