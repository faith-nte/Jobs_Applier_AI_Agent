const search = document.querySelector("input");
const board = document.querySelector("select");
const statusText = document.querySelector("p");
const list = document.querySelector("section");
const jobs = [];
const historyMode = location.hash === "#history" && !document.querySelector("#snapshot");
if (historyMode) {
  document.querySelector("h1").textContent = "Application history";
  document.title = "Application history · AIHawk";
  search.placeholder = "Search by title or company";
}

function render() {
  const query = search.value.trim().toLowerCase();
  const rows = jobs.filter(job => (!board.value || board.value === job.source) && (job.title + " " + (job.company || "")).toLowerCase().includes(query));
  statusText.textContent = rows.length + " of " + jobs.length + (historyMode ? " confirmed applications" : " roles to review · Opens the original listing in a new tab");
  list.replaceChildren();
  for (const row of rows) {
    const link = document.createElement("a");
    const target = new URL(row.url);
    if (target.protocol !== "https:" || !["www.linkedin.com","www.jobserve.com"].includes(target.host)) continue;
    link.href = target.href;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    link.textContent = row.title;
    if (historyMode) {
      const details = document.createElement("small");
      details.style.display = "block";
      details.textContent = [row.company, row.date ? new Date(row.date).toLocaleString("en-GB") : "Submission date unavailable"].filter(Boolean).join(" · ");
      const title = document.createElement("div");
      title.textContent = row.title;
      title.append(details);
      link.replaceChildren(title);
    }
    const label = document.createElement("small");
    label.textContent = row.source === "linkedin" ? "LinkedIn ↗" : "JobServe ↗";
    link.append(label);
    list.append(link);
  }
}
async function load() {
  if (document.querySelector("#snapshot")) {
    jobs.push(...JSON.parse(document.querySelector("#snapshot").textContent));
  } else {
    while (true) {
      const reply = await chrome.runtime.sendNativeMessage("local.aihawk.scan", {action:historyMode ? "history" : "list",offset:jobs.length});
      if (!reply.ok) throw new Error(reply.error);
      jobs.push(...reply.roles);
      if (!reply.roles.length || jobs.length >= reply.total) break;
    }
  }
  search.oninput = render;
  board.onchange = render;
  render();
}
load().catch(error => { statusText.textContent = error.message; });
