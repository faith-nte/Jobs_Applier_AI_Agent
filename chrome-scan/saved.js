const search = document.querySelector("input");
const board = document.querySelector("#board");
const age = document.querySelector("#age");
const statusText = document.querySelector("p");
const list = document.querySelector("section");
const jobs = [];
const snapshot = document.querySelector("#snapshot");
const historyMode = location.hash === "#history" && !snapshot;
const host = "local.aihawk.scan";
const boards = {linkedin:"LinkedIn",jobserve:"JobServe",indeed:"Indeed UK"};
const day = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/London"}).format(new Date());
let currentDay = day();
if (historyMode) {
  document.querySelector("h1").textContent = "Application history";
  document.title = "Application history · AIHawk";
  search.placeholder = "Search by title or company";
  age.hidden = true;
} else if (snapshot) {
  age.value = "all";
}

async function mark(row, button) {
  if (!confirm("Have you already submitted this application?\n\n" + row.title + "\n\nThis only updates your local history.")) return;
  button.disabled = true;
  try {
    const result = await chrome.runtime.sendNativeMessage(host,{action:"mark-applied",id:row.id});
    if (!result.ok || !result.marked) throw new Error("Check the application history before retrying.");
    jobs.splice(jobs.indexOf(row),1);
    render();
    statusText.textContent = "Marked as applied · " + statusText.textContent;
  } catch (error) {
    statusText.textContent = error.message;
    button.disabled = false;
  }
}

function render() {
  currentDay = day();
  const query = search.value.trim().toLowerCase();
  const rows = jobs.filter(job => {
    if (board.value && job.source !== board.value) return false;
    if (!historyMode && age.value === "today" && job.posted !== currentDay) return false;
    if (!historyMode && age.value === "unknown" && job.posted) return false;
    return (job.title + " " + (job.company || "")).toLowerCase().includes(query);
  });
  const unavailable = jobs.filter(row=>!row.posted).length;
  statusText.textContent = historyMode ? rows.length + " confirmed applications" :
    age.value === "today" ? rows.length + " posted today · " + currentDay + " (UK) · " + unavailable + " without a verified date across all boards" :
      rows.length + " roles · Check the posting date before applying";
  list.replaceChildren();
  for (const row of rows) {
    const target = new URL(row.url);
    if (target.protocol !== "https:" || !["www.linkedin.com","www.jobserve.com","uk.indeed.com"].includes(target.host)) continue;
    const line = document.createElement("article");
    const link = document.createElement("a");
    link.href = target.href;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    const title = document.createElement("div");
    title.textContent = row.title;
    const details = document.createElement("small");
    const stamp = historyMode ? (row.date ? new Date(row.date).toLocaleString("en-GB",{timeZone:"Europe/London"}) : "Submission date unavailable")
      : (row.posted ? "Posted " + row.posted : "Posting date unknown");
    details.textContent = [row.company,stamp].filter(Boolean).join(" · ");
    title.append(details);
    const label = document.createElement("small");
    label.textContent = boards[row.source] + " ↗";
    link.append(title,label);
    line.append(link);
    if (!historyMode && !snapshot && row.id) {
      const button = document.createElement("button");
      button.innerText = "Mark applied";
      button.onclick = () => mark(row, button);
      line.append(button);
    }
    list.append(line);
  }
}

async function load() {
  if (snapshot) {
    jobs.push(...JSON.parse(snapshot.textContent));
  } else {
    while (true) {
      const reply = await chrome.runtime.sendNativeMessage(host, {action:historyMode ? "history" : "list",offset:jobs.length});
      if (!reply.ok) throw new Error(reply.error);
      jobs.push(...reply.roles);
      if (!reply.roles.length || jobs.length >= reply.total) break;
    }
  }
  search.oninput = render;
  board.onchange = render;
  age.onchange = render;
  render();
  if (!snapshot) {
    setInterval(() => { if (day() !== currentDay) render(); }, 10000);
    window.addEventListener("focus", () => { if (day() !== currentDay) render(); });
    list.addEventListener("click", event => {
      if (!historyMode && age.value === "today" && day() !== currentDay) {
        event.preventDefault();
        render();
      }
    },true);
  }
}
load().catch(error => { statusText.textContent = error.message; });
