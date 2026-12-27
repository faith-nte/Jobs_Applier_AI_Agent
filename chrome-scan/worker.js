// Content scripts can check one LinkedIn ID or record a confirmation. Profile
// editing and the full application history are only available to extension pages.
chrome.runtime.onMessage.addListener((request, sender, reply) => {
  // The popup closes when its link opens a tab. Finish the database write here.
  if (sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("popup.html") &&
      request?.action === "open-job") {
    chrome.runtime.sendNativeMessage("local.aihawk.scan",{action:"open-job",id:request.id})
      .then(reply, () => reply({ok:false, error:"Tracker unavailable."}));
    return true;
  }
  if (sender.id !== chrome.runtime.id || sender.frameId !== 0 ||
      !sender.url?.startsWith("https://www.linkedin.com/jobs/") ||
      !["lookup", "answers", "cv", "confirm"].includes(request?.action)) return false;
  chrome.runtime.sendNativeMessage("local.aihawk.scan", request)
    .then(reply, () => reply({ok:false, error:"Local tracker unavailable."}));
  return true;
});
