const button = document.querySelector("#scan");
const message = document.querySelector("#message");
const roles = document.querySelector("#roles");
button.onclick = async () => {
  button.disabled = true;
  roles.replaceChildren();
  message.textContent = "Scanning listings… Keep this popup open.";
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    const [injection] = await chrome.scripting.executeScript({target:{tabId:tab.id}, func:scanJobs});
    const result = injection.result;
    if (result.source === "linkedin") {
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
    message.textContent = "Checking application history…";
    const reply = await chrome.runtime.sendNativeMessage("local.aihawk.scan", {source:result.source, jobs:result.jobs});
    if (!reply.ok) {
      message.textContent = reply.error;
      return;
    }
    message.textContent = reply.total + " found · " + reply.added + " new · " +
      reply.skipped + " skipped · " + reply.roles.length + " to review";
    if (result.source === "linkedin" && reply.total === 1) {
      message.textContent += ". Only one job ID detected. Try the standard Jobs search view.";
    }
    for (const job of reply.roles) {
      const link = document.createElement("a");
      link.textContent = job.title;
      link.href = job.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      roles.append(link);
    }
  } catch (error) {
    message.textContent = "Scan failed. " + error.message;
  } finally {
    button.disabled = false;
  }
};
