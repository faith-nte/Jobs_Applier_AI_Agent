const search = document.querySelector("input");
const board = document.querySelector("select");
const statusText = document.querySelector("p");
const list = document.querySelector("section");
const jobs = [];

function render() {
  const query = search.value.trim().toLowerCase();
  const rows = jobs.filter(job => (!board.value || board.value === job.source) && job.title.toLowerCase().includes(query));
  statusText.textContent = rows.length + " of " + jobs.length + " roles to review · Opens the original listing in a new tab";
  list.replaceChildren();
  for (const row of rows) {
    const link = document.createElement("a");
    link.href = row.url;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    link.textContent = row.title;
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
      const reply = await chrome.runtime.sendNativeMessage("local.aihawk.scan", {action:"list",offset:jobs.length});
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
