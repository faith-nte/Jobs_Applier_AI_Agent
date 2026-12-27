// Only started by the popup. No network access and no scripted clicks.
function browseJobs(action) {
  const onSearch = () => location.protocol === "https:" &&
    ["linkedin.com", "www.linkedin.com"].includes(location.hostname) &&
    /^\/jobs\/(search|search-results|collections)(\/|$)/i.test(location.pathname);
  if (action === "status") return Boolean(globalThis.aihawkCollector);
  if (action === "finish") {
    const active = globalThis.aihawkCollector;
    if (!active) return {error: "Collection ended. Start again on a search page."};
    active.stop();
    return {source:"linkedin", jobs:[...active.jobs.values()]};
  }
  if (!onSearch() || action !== "start" || globalThis.aihawkCollector) return false;

  const jobs = new Map();
  const panel = document.createElement("aside");
  const shadow = panel.attachShadow({mode:"closed"});
  panel.style.cssText = "position:fixed;bottom:24px;left:20px;z-index:2147483646;";
  const badge = document.createElement("button");
  badge.style.cssText = "padding:12px 16px;border-radius:10px;border:0;background:#005944;color:white;font:600 14px system-ui;cursor:pointer;box-shadow:0 4px 16px #0002";
  shadow.append(badge);
  document.body.append(panel);
  let last = "";
  let stable = 0;
  let timer;
  let expiry;
  const stop = () => {
    clearInterval(timer);
    clearTimeout(expiry);
    panel.remove();
    delete globalThis.aihawkCollector;
  };
  function sample() {
    if (!onSearch()) return stop();
    const id = new URL(location.href).searchParams.get("currentJobId");
    const root = document.querySelector(".jobs-search__job-details--container, .jobs-details, [data-view-name='job-details']") || document;
    const titleLink = root.querySelector('h1 a[href*="/jobs/view/"], .job-details-jobs-unified-top-card__job-title a');
    const heading = titleLink || root.querySelector('h1, .job-details-jobs-unified-top-card__job-title, [data-view-name="job-title"]');
    const title = (heading?.innerText || "").trim().split("\n")[0].trim().slice(0,180);
    const detailId = titleLink?.href.match(/\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?(?:[?#]|$)/)?.[1];
    const key = id + ":" + title;
    stable = key === last ? stable + 1 : 0;
    last = key;
    if (!/^\d{6,16}$/.test(id || "") || !title || (detailId && detailId !== id)
        || /^(?:share (?:negative|positive) feedback|jobs? search|search results|[0-9,]+ jobs?\b|jobs? for\b)/i.test(title)
        || stable < 2 || root.querySelector('[aria-busy="true"] h1')) {
      badge.textContent = "AIHawk · " + jobs.size + " collected · Waiting for role…";
      return;
    }
    if (jobs.size < 200 || jobs.has(id)) {
      jobs.set(id,{url:"https://www.linkedin.com/jobs/view/" + id + "/",title,
        ...(detailId === id ? globalThis.aihawkMethod?.(root,id,true) : {}),
        posting:globalThis.aihawkPosting?.(root,true), applied:Boolean(root.querySelector(".jobs-s-apply [data-applied=true]"))});
    }
    badge.textContent = "AIHawk · " + jobs.size + " collected · Open extension to save";
  }
  badge.title = "Click to pause or resume. Open AIHawk to save.";
  badge.onclick = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
      badge.textContent = "AIHawk · Paused · " + jobs.size + " collected";
    } else {
      timer = setInterval(sample,300);
    }
  };
  globalThis.aihawkCollector = {jobs,stop};
  timer = setInterval(sample,300);
  expiry = setTimeout(stop, 10 * 60 * 1000);
  sample();
  return true;
}
