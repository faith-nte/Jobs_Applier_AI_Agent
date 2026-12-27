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
