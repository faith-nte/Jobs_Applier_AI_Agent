const search = document.querySelector("input");
const board = document.querySelector("#board");
const age = document.querySelector("#age");
const statusText = document.querySelector("p");
const list = document.querySelector("section");
const jobs = [];
const snapshot = document.querySelector("#snapshot");
const openedMode = location.hash === "#opened" && !snapshot;
const historyMode = location.hash === "#history" && !snapshot;
const host = "local.aihawk.scan";
const boards = {linkedin:"LinkedIn",jobserve:"JobServe",indeed:"Indeed UK"};
const day = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/London"}).format(new Date());
let currentDay = day();
if (!historyMode && !openedMode && !snapshot) {
  document.querySelector("h1").textContent = "Easy Apply jobs";
  board.hidden = true;
}
if (snapshot) document.querySelector("#views")?.remove();
if (openedMode) {
  document.querySelector("h1").textContent = "Opened jobs";
  document.title = "Opened jobs · AIHawk";
  age.value = "all";
}
if (historyMode) {
  document.querySelector("h1").textContent = "Application history";
  document.title = "Application history · AIHawk";
  search.placeholder = "Search by title or company";
  age.hidden = true;
} else if (snapshot) {
  age.value = "all";
}

const busy = new Set();
const changes = !snapshot && typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("aihawk-queue") : null;
function removeRole(id) {
  const index = jobs.findIndex(job => job.id === id);
  if (index >= 0) jobs.splice(index,1);
  render();
}

async function review(row, restore) {
  if (busy.has(row.id)) return;
  busy.add(row.id);
  try {
    const result = await chrome.runtime.sendNativeMessage(host,{action:restore ? "restore-job" : "open-job", id:row.id});
    if (!result.ok) throw new Error(result.error);
    if (restore && !["new","scored","shortlisted"].includes(result.status)) {
      throw new Error("Role already tracked. Check application history.");
    }
    removeRole(row.id);
    changes?.postMessage("refresh");
    statusText.textContent = (restore ? "Restored to saved jobs · " : "Applied by click · ") + statusText.textContent;
  } catch (error) {
    statusText.textContent = "Could not update the list. " + error.message;
  } finally {
    busy.delete(row.id);
  }
}

async function mark(row, button) {
  if (!confirm("Have you already submitted this application?\n\n" + row.title + "\n\nThis only updates your local history.")) return;
  button.disabled = true;
  try {
    const result = await chrome.runtime.sendNativeMessage(host,{action:"mark-applied",id:row.id});
    if (!result.ok || !result.marked) throw new Error("Check the application history before retrying.");
    if (historyMode) await reloadRows();
    else removeRole(row.id);
    changes?.postMessage("refresh");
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
  statusText.textContent = historyMode ? rows.length + " applications · " + rows.filter(r => r.byClick).length + " marked by click" :
    age.value === "today" ? rows.length + " posted today · " + currentDay + " (UK) · " + unavailable + " without a verified date across all boards" :
      rows.length + " roles · Check the posting date before applying";
  if (!historyMode && !snapshot) {
    statusText.textContent = (openedMode ? "Opened" : "Saved") + " · " + jobs.length + " total · " + statusText.textContent;
  }
  if (!historyMode && !openedMode && !jobs.length) {
    statusText.textContent = "0 total · No verified Easy Apply jobs saved. Rescan LinkedIn with the Easy Apply filter on. Older scans have no badge data.";
  }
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
    details.textContent = [historyMode ? (row.byClick ? "Applied by click" : "Confirmed submission") : "",row.company,stamp].filter(Boolean).join(" · ");
    title.append(details);
    const label = document.createElement("small");
    label.textContent = boards[row.source] + " ↗";
    link.append(title,label);
    if (!historyMode && !openedMode && !snapshot && row.id) {
      const open = event => {
        if (event.defaultPrevented || event.button > 1 || event.altKey) return;
        review(row, false);
      };
      link.addEventListener("click", open);
      link.addEventListener("auxclick", open);
    }
    line.append(link);
    if ((!historyMode || row.byClick) && !snapshot && row.id) {
      if (openedMode || row.byClick) {
        const restore = document.createElement("button");
        restore.textContent = "Restore";
        restore.onclick = () => review(row, true);
        line.append(restore);
      }
      const button = document.createElement("button");
      button.innerText = row.byClick ? "Confirm submission" : "Mark applied";
      button.onclick = () => mark(row, button);
      line.append(button);
    }
    list.append(line);
  }
}

async function reloadRows() {
  const next = [];
  const action = historyMode ? "history" : openedMode ? "opened" : "list";
  while (true) {
    const reply = await chrome.runtime.sendNativeMessage(host, {action,offset:next.length,easyOnly:true});
    if (!reply.ok) throw new Error(reply.error);
    next.push(...reply.roles);
    if (!reply.roles.length || next.length >= reply.total) break;
  }
  jobs.splice(0,jobs.length,...next);
  render();
}

function syncView() {
  reloadRows().catch(error => {statusText.textContent = error.message;});
}

async function load() {
  if (snapshot) {
    jobs.push(...JSON.parse(snapshot.textContent));
  } else {
    await reloadRows();
    if (changes) changes.onmessage = syncView;
    window.addEventListener("focus", syncView);
    window.addEventListener("hashchange", () => location.reload());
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
