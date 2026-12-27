// Invoked by the popup in the same isolated world as the scanner. Inspect one listing only.
globalThis.aihawkPosting = function posting(card, detail = false) {
  if (!card) return "";
  const scope = detail ? card.querySelector(
    ".job-details-jobs-unified-top-card__primary-description-container, .jobs-unified-top-card__subtitle-primary-grouping, [data-view-name='job-primary-description'], .job-details-jobs-unified-top-card__primary-description-container, .job-details-jobs-unified-top-card, .jobs-unified-top-card"
  ) : card;
  if (!scope) return "";
  const text = (scope.innerText || "").replace(/\s+/g, " ");
  if (/\bre-?posted\b/i.test(text)) return "Reposted";
  const selector = 'time[datetime], [itemprop=datePosted], .job-search-card__listed-date, .job-card-container__listed-time, .date-posted, .jobListPosted, .jobListDate, [data-testid="myJobsStateDate"], [data-testid="job-age"]';
  const posted = /^(?:(?:posted|published|listed)(?: on)?[: ]+)?(?:today|yesterday|just posted|just now|moments ago|\d{1,3}\s*(?:seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)(?: ago)?|\d{1,2}[ /](?:[a-z]{3,9}|\d{1,2})[ /]\d{4}|\d{4}-\d\d-\d\d)$/i;
  const leaves = [...scope.querySelectorAll("span, small, time, li, footer, p, div")].filter(el =>
      !el.childElementCount && el.getClientRects().length && !el.closest("a,button"));
  if (leaves.some(el => /^re-?posted\b/i.test(el.innerText.trim()))) return "Reposted";
  const elements = scope.querySelectorAll(selector);
  for (const el of elements) {
    if (/deadline|closing|expiry|expires|validThrough|applied|viewed|saved/i.test([el.className,el.getAttribute("itemprop"),el.getAttribute("aria-label"),el.parentElement?.innerText?.slice(0,24)].join(" "))) continue;
    const stamp = el.getAttribute("datetime") || el.getAttribute("content");
    if (stamp && /^\d{4}-\d\d-\d\d(?:T|$)/.test(stamp)) return stamp;
    const label = (el.innerText || el.getAttribute("aria-label") || "").trim();
    if (posted.test(label)) return label;
  }
  const parts = [scope.innerText || "", ...leaves.map(el => el.innerText)];
  const labels = parts.join("\n").split(/[\n·•|]/).map(x => x.trim());
  const match = labels.find(label => posted.test(label) && !/^\d+$/i.test(label));
  if (match) return match;
  const inline = parts.join(" ").match(/\b(?:posted|published|listed)(?: on)?[: ]+(today|yesterday|\d{1,3}\s*(?:seconds?|minutes?|hours?|days?) ago|\d{1,2} [a-z]{3,9} \d{4})\b/i);
  return inline?.[1] || "";
};

// Never inherit a result from the search filter, another card, or the description.
globalThis.aihawkMethod = function method(root, id, detail = false) {
  if (!root || !id || !/^\d{6,16}$/.test(id)) return {};
  const scope = detail ? root.querySelector(
    ".jobs-s-apply, .job-details-jobs-unified-top-card, .jobs-unified-top-card, [data-view-name='job-apply-button']"
  ) : root;
  if (!scope || scope === document || scope === document.body) return {};
  for (const link of scope.querySelectorAll('a[href*="/jobs/view/"]')) {
    const linked = new URL(link.href).pathname.match(/\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?$/)?.[1];
    if (linked && linked !== id) return {};
  }
  for (const el of scope.querySelectorAll("[data-occludable-job-id],[data-job-id],[data-job-posting-id]")) {
    if (["data-occludable-job-id","data-job-id","data-job-posting-id"].some(key =>
        el.hasAttribute(key) && el.getAttribute(key) !== id)) return {};
  }
  const nodes = [scope,...scope.querySelectorAll("button,span,li,small,footer,[aria-label],[title],.jobs-apply-button,div")];
  let easy = false;
  for (const el of nodes) {
    if (el.closest("nav, [role=toolbar], .jobs-description, [data-view-name='job-description']")) continue;
    const button = el.matches('button, [role=button], a.jobs-apply-button');
    const text = el.childElementCount && !button ? "" : el.innerText;
    const fields = [text,el.getAttribute("aria-label"),el.getAttribute("title")];
    for (const raw of fields) {
      if (!raw) continue;
      const label = raw.replace(/\s+/g," ").trim();
      if (/^(?:apply on (?:company|employer)(?:'s)? (?:site|website)|external apply|apply externally|apply on external site)/i.test(label) ||
          (button && /^Apply(?: to .*)?$/i.test(label))) return {external:true};
      if (/^Easy Apply(?: to .+)?$/i.test(label)) easy = true;
    }
  }
  return easy ? {easyApply:true} : {};
};
