const form = document.querySelector("form");
const rows = document.querySelector("#rows");
const save = form.querySelector("[type=submit]");
const statusLine = document.querySelector("#status");
function add(question="",answer="") {
  const row = document.createElement("div");
  for (const [title, value, hint] of [["Question",question,"e.g. First name"],["Approved answer",answer,"Your answer"]]) {
    const label = document.createElement("label");
    label.textContent = title;
    const input = document.createElement("input");
    input.placeholder = hint;
    input.autocomplete = "off";
    input.maxLength = 300;
    input.value = value;
    label.append(input);
    row.append(label);
  }
  const remove = document.createElement("button");
  remove.textContent = "Remove";
  remove.type = "button";
  remove.onclick = () => {row.remove(); statusLine.textContent = "Save to keep this change.";};
  row.append(remove);
  rows.append(row);
}
async function send(data) {
  const result = await chrome.runtime.sendNativeMessage("local.aihawk.scan",data);
  if (!result.ok) throw new Error("Check the saved PDF, blank fields and duplicate questions.");
  return result;
}
document.querySelector("#add").onclick = () => add();
form.oninput = () => {statusLine.textContent = "Unsaved changes";};
form.onsubmit = async event => {
  event.preventDefault();
  const answers = [];
  for (const row of rows.children) {
    const [question,answer] = [...row.querySelectorAll("input")].map(input => input.value.trim());
    if (!question && !answer) continue;
    if (!question || !answer) {
      statusLine.textContent = "Fill both columns or remove the incomplete row.";
      return;
    }
    answers.push({question,answer});
  }
  save.disabled = true;
  try {
    await send({action:"save-answers",answers});
    statusLine.textContent = answers.length + " approved answers saved locally.";
  } catch (error) {statusLine.textContent = error.message;}
  finally {save.disabled = false;}
};
send({action:"answers"}).then(profile => {
  document.querySelector("#cv").textContent = profile.cv;
  for (const [question,answer] of Object.entries(profile.answers)) add(question,answer);
  if (!rows.children.length) add();
  save.disabled = false;
}).catch(error => {statusLine.textContent = error.message;});
