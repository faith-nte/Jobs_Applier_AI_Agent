// The user navigates Easy Apply. Never click Next, Review, or Submit.
(() => {
  const visible = el => el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden";
  const tidy = s => (s || "").replace(/\s+/g, " ").trim();
  const normal = s => tidy(s).replace(/[ *]+$/g, "").toLowerCase();
  const first = (parent, selector) => [...parent.querySelectorAll(selector)].find(visible);
  const details = ".jobs-search__job-details--container, .jobs-details, .job-view-layout, [data-view-name='job-details']";
  const jobLink = /\/jobs\/view\/(?:[^/]+-)?(\d{6,16})\/?$/;
  const receiptSelector = '[role="alert"], [role="status"], [role="dialog"], .artdeco-toast-item, .jobs-easy-apply-content__success-message, .artdeco-modal, .jobs-s-apply';
  let active = null;
  let pending = null;
  let saving = false;

  function listing() {
    const url = new URL(location.href);
    if (url.origin !== "https://www.linkedin.com" || !url.pathname.startsWith("/jobs/")) return null;
    const ref = url.pathname.match(jobLink)?.[1] || url.searchParams.get("currentJobId");
    if (!/^\d{6,16}$/.test(ref || "")) return null;
    const root = first(document, details) || document;
    const heading = first(root, ".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, h1, [data-view-name='job-title']");
    if (!heading) return null;
    const link = heading.closest("a") || heading.querySelector("a[href*='/jobs/view/']");
    if (link && new URL(link.href).pathname.match(jobLink)?.[1] !== ref) return null;
    const title = tidy(heading.innerText.split("\n")[0]).slice(0,180);
    if (!title || /^(?:job search|jobs for|share .*feedback|[0-9,]+ jobs?\b)/i.test(title)) return null;
    const company = tidy(first(root, ".job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name, .topcard__org-name-link, [data-view-name='job-company'], .job-details-jobs-unified-top-card__primary-description-container a[href*='/company/']")?.innerText).slice(0,160);
    return {ref, title, company};
  }

  function dialog() {
    const options = [...document.querySelectorAll('[role="dialog"], .jobs-easy-apply-modal, .artdeco-modal')].filter(el =>
      visible(el) && (el.matches(".jobs-easy-apply-modal") ||
      /^(?:apply to |easy apply\b)/i.test(tidy(el.querySelector("h2, h1, [role=heading]")?.innerText || el.getAttribute("aria-label")))));
    return options.find(el => !options.some(other => other !== el && el.contains(other)));
  }

  function matchesForm(form, job) {
    if (!form || !job || listing()?.ref !== job.ref) return false;
    const name = tidy(form.querySelector("h2,h1,[role=heading]")?.innerText || form.getAttribute("aria-label"));
    const company = name.replace(/^apply to\s+/i, "");
    if (/^apply to /i.test(name) && job.company && normal(company) !== normal(job.company)) return false;
    return [...form.querySelectorAll('a[href*="/jobs/view/"]')].every(a => new URL(a.href).pathname.match(jobLink)?.[1] === job.ref);
  }

  async function local(action, extra={}) {
    const reply = await chrome.runtime.sendMessage({action,...extra});
    if (!reply?.ok) throw new Error("Tracker unavailable");
    return reply;
  }

  const host = document.createElement("aside");
  const shadow = host.attachShadow({mode:"closed"});
  shadow.innerHTML = `<style>
  :host{all:initial;position:fixed;bottom:18px;left:18px;z-index:2147483645;font:14px/1.4 system-ui;color:#f6fffb}
  div{background:#103c33;max-width:min(310px,72vw);padding:13px 15px;border-radius:12px;box-shadow:0 4px 20px #0003}
  b{font-size:12px;color:#a5f0ce}p{margin:5px 0;overflow-wrap:anywhere}
  button{font:600 13px system-ui;cursor:pointer;background:#c8f7e4;color:#103c33;border:0;border-radius:6px;padding:8px 12px;margin-top:6px}
  #hide{float:right;margin:0 0 0 8px;padding:0 5px;background:transparent;color:white;font-size:18px}
  </style><div><button id="hide" aria-label="Hide helper">×</button><b>AIHawk · Easy Apply</b><p role="status"></p><button id="fill" hidden>Fill approved fields</button><small hidden>On a résumé step, filling may upload your master PDF to LinkedIn immediately.</small></div>`;
  const message = shadow.querySelector("p");
  const fill = shadow.querySelector("#fill");
  const uploadHint = shadow.querySelector("small");
  shadow.querySelector("#hide").onclick = () => host.remove();

  function fillAnswers(form, answers) {
    let count = 0;
    const allowed = 'input:not([type]), input[type=text], input[type=tel], input[type=email], input[type=number], select';
    for (const field of form.querySelectorAll(allowed)) {
      if (!visible(field) || field.disabled || field.readOnly || field.matches(":disabled") || field.autocomplete === "one-time-code") continue;
      const caption = field.labels?.[0]?.cloneNode(true);
      caption?.querySelectorAll("input, textarea, select, button").forEach(el => el.remove());
      const label = normal(caption?.textContent || field.getAttribute("aria-label"));
      if (!label || /password|verification code|one.time|security code|signature|national insurance|passport|social security|consent|terms of/i.test(label)) continue;
      if (!Object.hasOwn(answers,label)) continue;
      let value = answers[label];
      if (field.tagName === "SELECT") {
        const option = [...field.options].find(o => !o.disabled && normal(o.text) === normal(value));
        if (!option || (field.value && !/^select\b/i.test(field.selectedOptions[0]?.text.trim()))) continue;
        value = option.value;
      } else if (field.value.trim()) continue;
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value").set;
      setter.call(field,value);
      field.dispatchEvent(new Event("input",{bubbles:true}));
      field.dispatchEvent(new Event("change",{bubbles:true}));
      count++;
    }
    for (const group of form.querySelectorAll("fieldset")) {
      const label = normal(group.querySelector("legend")?.innerText.split("\n")[0]);
      if (!visible(group) || !Object.hasOwn(answers,label) || group.querySelector("input:checked")) continue;
      const choices = [...group.querySelectorAll('input[type=radio]:enabled')].filter(el =>
        normal(el.labels?.[0]?.innerText) === normal(answers[label]));
      if (choices.length === 1) {
        choices[0].click();
        count++;
      }
    }
    return count;
  }

  async function resume(form, job, name) {
    if (!matchesForm(form,job) || !form.isConnected || pending) return "Check the open step.";
    const section = [...form.querySelectorAll(".jobs-document-upload, .jobs-resume-picker, .js-jobs-document-upload__container, fieldset, section, .jobs-easy-apply-form-section__grouping")]
      .find(el => /^(?:resume|cv|résumé)s?\b/i.test(tidy(el.innerText)));
    const area = section || form;
    const documentName = s => tidy(s).toLowerCase() === name.toLowerCase();
    const saved = [...area.querySelectorAll("label, .jobs-resume-picker__resume, .jobs-resume-picker__resume-name, [role=radio]")]
      .find(el => el.innerText?.split("\n").some(documentName));
    if (saved) {
      const item = saved.closest(".jobs-resume-picker__resume, [role=radio], label") || saved;
      const radio = item.control || item.querySelector('input[type=radio]');
      if (radio?.type === "radio" && !radio.disabled) {
        if (!radio.checked) radio.click();
        return radio.checked ? "Master CV selected." : "Check CV selection.";
      }
      if (item.matches('[role=radio]')) {
        if (item.getAttribute("aria-checked") !== "true") item.click();
        return "Check CV selection.";
      }
    }
    const inputs = [...area.querySelectorAll('input[type=file]:enabled')].filter(el => {
      const label = [el.id,el.name,el.getAttribute("aria-label"),el.labels?.[0]?.innerText].join(" ");
      return !/cover|letter|photo/i.test(label) && (/resume|résumé|\bcv\b/i.test(label) || section && area.querySelectorAll('input[type=file]').length === 1);
    });
    if (inputs.length !== 1) return section ? "Check your CV manually." : "";
    const input = inputs[0];
    if (input.files.length) return "Check existing attachment.";
    if (area.querySelector('.jobs-resume-picker__resume input[type=radio]:checked, .jobs-resume-picker [role=radio][aria-checked=true]')) return "Check selected CV manually.";
    const bytes = [];
    let offset = 0, size, digest;
    do {
      const part = await local("cv",{ref:job.ref,offset});
      if (part.name !== name || (digest && digest !== part.digest)) throw new Error("CV changed");
      digest = part.digest;
      size = part.size;
      const chunk = Uint8Array.from(atob(part.chunk), c => c.charCodeAt(0));
      if (!chunk.length || size > 2097152) throw new Error("Invalid PDF");
      bytes.push(chunk);
      offset += chunk.length;
    } while (offset < size);
    if (pending || offset !== size || !matchesForm(form,job) || !input.isConnected || input.files.length) return "Check CV manually.";
    const transfer = new DataTransfer();
    transfer.items.add(new File(bytes,name,{type:"application/pdf"}));
    input.files = transfer.files;
    input.dispatchEvent(new Event("change",{bubbles:true}));
    return "Master CV attached. Check upload.";
  }

  function confirmation(job) {
    for (const node of document.querySelectorAll(receiptSelector)) {
      if (!visible(node)) continue;
      if ([...node.querySelectorAll('a[href*="/jobs/view/"]')].some(a =>
          new URL(a.href).pathname.match(jobLink)?.[1] !== job.ref)) continue;
      for (const line of node.innerText.split("\n").map(tidy)) {
        const match = line.match(/^(?:your )?application (?:has been |was )?(?:successfully )?(sent|submitted|received)(?: successfully)?(?: to (.+?))?[.!]?$/i);
        if (match && (!match[2] || (job.company && normal(match[2]) === normal(job.company)))) {
          return match[1].toLowerCase();
        }
      }
    }
    return null;
  }

  function alreadyApplied() {
    const root = first(document,details) || document.querySelector(".job-details-jobs-unified-top-card, .jobs-unified-top-card, .jobs-s-apply");
    return Boolean(root && [...root.querySelectorAll("button, .jobs-s-apply, .jobs-details-top-card__apply-error, [data-view-name='job-apply-button'], .jobs-post-apply, .artdeco-inline-feedback")]
      .some(el => visible(el) && /^(?:applied(?:\s+.+ ago)?|you applied(?:\s+.+ ago)?|application submitted)[.!]?$/i.test(tidy(el.innerText))));
  }

  fill.addEventListener("click", async event => {
    if (!event.isTrusted || pending || !active || active.blocked || !active.ready) return;
    const job = active;
    const form = dialog();
    if (!matchesForm(form,job) || alreadyApplied()) {
      message.textContent = "Check the selected job and Easy Apply form.";
      return;
    }
    fill.disabled = true;
    try {
      const check = await local("lookup",{ref:job.ref});
      if (check.easyApply === false) {
        job.notToday = true;
        fill.hidden = true;
        message.textContent = "Easy Apply unverified. Rescan the LinkedIn listing first.";
        return;
      }
      if (check.today && check.posted !== check.today) {
        job.notToday = true;
        fill.hidden = true;
        message.textContent = "Posting date is older or unknown. Check the listing.";
        return;
      }
      if (check.blocked) {
        job.blocked = true;
        fill.hidden = true;
        message.textContent = "Application already tracked. Check history first.";
        return;
      }
      const profile = await local("answers");
      if (active !== job || pending || !matchesForm(form,job) || !form.isConnected) return;
      const n = fillAnswers(form,profile.answers);
      const note = await resume(form,job,profile.cv);
      if (active === job && !pending) {
        message.textContent = [note, n + " filled. Check the rest and continue manually."].filter(Boolean).join(" ");
      }
    } catch {
      message.textContent = "Check your saved answers, local PDF and open form.";
    } finally {
      fill.disabled = false;
    }
  });

  // Arm only on a real user submission in the matching dialog. A click alone is not proof.
  document.addEventListener("click", event => {
    const button = event.target.closest?.("button, [role=button]");
    const job = listing();
    const form = dialog();
    if (!event.isTrusted || !job || !form || !button || !form.contains(button) || !matchesForm(form,job)) return;
    if (!/^submit application$/i.test(tidy(button.innerText || button.getAttribute("aria-label")))) return;
    if (confirmation(job) || alreadyApplied()) return;
    const heading = tidy(form.querySelector("h2,h1,[role=heading]")?.innerText);
    const employer = /^apply to /i.test(heading) ? heading.slice(9).trim() : "";
    pending = {...job, company:job.company || employer, until: Date.now() + 90000};
    fill.hidden = true;
    message.textContent = "Waiting for LinkedIn’s confirmation…";
  }, true);

  async function refresh() {
    const job = listing();
    if (pending && (!location.pathname.startsWith("/jobs/") || (job && job.ref !== pending.ref) ||
        (new URL(location.href).searchParams.get("currentJobId") || location.pathname.match(jobLink)?.[1]) !== pending.ref)) {
      pending = null;
    }
    if (saving) return;
    if (pending) {
      const attempt = pending;
      const evidence = confirmation(attempt);
      if (Date.now() > attempt.until) {
        pending = null;
        message.textContent = "No receipt detected. Check LinkedIn before trying again.";
      } else if (evidence) {
        saving = true;
        try {
          await local("confirm", {ref:attempt.ref, title:attempt.title, company:attempt.company, evidence});
          if (active?.ref === attempt.ref) {
            active.blocked = true;
            message.textContent = "Application confirmed · Saved in history";
          }
        } catch {
          message.textContent = "Receipt detected. Could not save. Check history before retrying.";
        } finally {
          if (attempt === pending) pending = null;
          saving = false;
        }
      }
      return;
    }
    if (!job) {
      if (!pending) {
        host.remove();
        active = null;
      }
      return;
    }
    if (active?.ref !== job.ref) {
      active = job;
      document.body.append(host);
      message.textContent = "Checking history…";
      fill.hidden = true;
      try {
        const result = await local("lookup",{ref:job.ref});
        if (active !== job || pending) return;
        job.ready = true;
        job.notToday = result.easyApply === false || (result.today && result.posted !== result.today);
        job.blocked = result.blocked || alreadyApplied();
        message.textContent = job.blocked ? "Already applied or pending verification. Check history." :
          result.easyApply === false ? "Easy Apply not verified. Scan the badged listing first." :
          job.notToday ? "Date outside today or unknown. Rescan a dated listing before using the helper." :
          "Open Easy Apply. You control the final submission.";
      } catch {
        if (active === job) message.textContent = "Tracker unavailable. Refresh to retry.";
      }
    }
    if (active?.ready && !pending) {
      if (alreadyApplied() && !active.blocked) {
        active.blocked = true;
        message.textContent = "LinkedIn shows Applied. Check your history.";
      }
      const currentForm = dialog();
      fill.hidden = active.blocked || active.notToday || !matchesForm(currentForm,job);
      uploadHint.hidden = fill.hidden || !currentForm?.querySelector('input[type=file]');
      if (!uploadHint.hidden) uploadHint.style.display = "block";
      else uploadHint.style.display = "none";
    }
  }
  let queued = false;
  function schedule() {
    if (!chrome.runtime?.id) return;
    if (queued) return;
    queued = true;
    setTimeout(() => {queued = false; refresh().catch(() => {fill.hidden = true;});}, 150);
  }
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-hidden","open"]});
  setInterval(schedule,1200);
  schedule();
})();
