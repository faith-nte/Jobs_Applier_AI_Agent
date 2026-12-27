const button = document.querySelector("#scan");
const message = document.querySelector("#message");
const roles = document.querySelector("#roles");
const browse = document.querySelector("#browse");
async function inTab(func, ...args) {
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
  if (func === scanJobs || (func === browseJobs && args[0] === "start")) {
    await chrome.scripting.executeScript({target:{tabId:tab.id}, files:["posting.js"]});
  }
  const [injection] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func, args});
  return injection.result;
}
function setCollecting(active) {
  browse.hidden = false;
  browse.textContent = active ? "Finish and save" : "Collect as I browse";
  button.hidden = active;
  if (active) message.textContent = "Select roles in the results and wait for the count to change. Finish here within 10 minutes.";
}
async function init() {
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
  if (/^https:\/\/(?:www\.)?linkedin\.com\/jobs\/(?:search-results|search|collections)(?:\/|$)/i.test(tab.url || "")) {
    setCollecting(await inTab(browseJobs,"status"));
  }
}
init().catch(() => { button.hidden = false; });
browse.onclick = async () => {
  try {
    if (button.hidden) {
      await run(true);
    } else if (await inTab(browseJobs,"start")) {
      window.close();
    } else {
      message.textContent = "Open a LinkedIn results page.";
    }
  } catch (error) {
    message.textContent = error.message;
  }
};
button.onclick = () => run(false);
async function run(finish) {
  browse.disabled = true;
  button.disabled = true;
  roles.replaceChildren();
  message.textContent = "Scanning listings… Keep this popup open.";
  try {
    const result = finish ? await inTab(browseJobs, "finish") : await inTab(scanJobs);
    if (finish) setCollecting(false);
    if (!finish && result.source === "linkedin") {
      const info = result.diagnostics;
      const details = document.createElement("small");
      details.textContent = "LinkedIn · " + chrome.runtime.getManifest().version + " · " +
        info.cards + " card elements · " + info.links + " links · " + info.frames + " frames";
      roles.append(details);
      if (info.classic && result.jobs.length < 2) {
        const fallback = document.createElement("a");
        fallback.href = info.classic;
        fallback.target = "_blank";
        fallback.rel = "noopener noreferrer";
        fallback.textContent = "Open standard search with these filters";
        roles.append(fallback);
      }
    }
    if (result.error || !result.jobs.length) {
      message.textContent = result.error || "No job links found. Check you’re signed in, scroll the results and try again. JobServe may need Classic View.";
      return;
    }
    if (result.source !== "linkedin") {
      message.textContent = "Easy Apply only · This board does not show LinkedIn Easy Apply roles. No jobs added.";
      return;
    }
    message.textContent = "Checking Easy Apply and history…";
    const reply = await chrome.runtime.sendNativeMessage("local.aihawk.scan", {source:result.source, jobs:result.jobs, todayOnly:true,easyOnly:true});
    if (!reply.ok) {
      message.textContent = reply.error;
      return;
    }
    message.textContent = reply.total + " found · " + reply.added + " new to tracker · " +
      reply.roles.length + " Easy Apply roles posted today (UK)";
    if (!reply.roles.length) {
      message.textContent += ". Check for the Easy Apply badge and a clear posting date on each card.";
    }
    if (!finish && result.source === "linkedin" && reply.total === 1 && reply.roles.length) {
      message.textContent += ". Only one job ID detected. Use Collect as I browse to capture more roles.";
    }
    for (const job of reply.roles) {
      const link = document.createElement("a");
      link.textContent = job.title;
      link.href = job.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (job.id) {
        const opened = event => {
          if (event.defaultPrevented || event.button > 1 || event.altKey) return;
          chrome.runtime.sendMessage({action:"open-job",id:job.id}).then(result=>{
            if (!result?.ok) throw new Error("Could not record opening.");
            link.remove();
            message.textContent = roles.querySelectorAll("a[data-role]").length + " left in this scan · Applied by click";
          }).catch(()=>{message.textContent="Opening could not be recorded. Check Saved jobs.";});
        };
        link.dataset.role = job.id;
        link.addEventListener("click", opened);
        link.addEventListener("auxclick", opened);
      }
      roles.append(link);
    }
  } catch (error) {
    message.textContent = "Scan failed. " + error.message;
  } finally {
    button.disabled = false;
    browse.disabled = false;
  }
};
