import { CLOUD, SignedOut, call, cleanAddress, connect, connection, connections, disconnect, passGate, use } from "./jobrat.js";

const $ = (id) => document.getElementById(id), host = (base) => new URL(base).host;
let adding = false;

function row(c, chosen, many) {
  const box = document.createElement("div"), label = document.createElement("label"), name = document.createElement("span"), off = document.createElement("button");
  box.className = "address"; name.textContent = host(c.base); off.textContent = "Disconnect"; off.className = "small-button";
  off.setAttribute("aria-label", "Disconnect " + host(c.base));
  off.onclick = async () => { await disconnect(c.base); await draw(); };
  if (many) { const r = document.createElement("input"); r.type = "radio"; r.name = "current"; r.checked = chosen; r.onchange = () => use(c.base); label.append(r); }
  else label.innerHTML = '<svg aria-hidden="true"><use href="icons/ui.svg#check"/></svg>';
  label.append(name); box.append(label);
  if (!c.refresh) { const again = document.createElement("button"); again.textContent = "Sign in again"; again.className = "small-button"; again.onclick = () => signIn(c.base, again); box.append(again); }
  box.append(off);
  return box;
}

async function draw() {
  const all = await connections(), now = await connection();
  $("head").textContent = all.length ? "Connected" : "Connect your JobRat";
  $("say").textContent = all.length ? "Open a job ad and press the JobRat button next to the address bar. If you don't see it, press the puzzle piece and pin JobRat." : "Sign in to the JobRat you use, then press Allow.";
  $("list").replaceChildren($("listHead") || "", ...all.map((c) => row(c, c.base === now.base, all.length > 1)));
  $("on").hidden = !all.length; $("more").hidden = adding; $("add").hidden = all.length && !adding;
  $("cloud").hidden = $("or").hidden = all.some((c) => c.base === CLOUD);
  $("go").className = $("cloud").hidden ? "" : "plain";
}

const wrong = (text) => { $("wrong").lastElementChild.textContent = text && text + "."; $("wrong").hidden = !text; };

async function signIn(base, button) {
  wrong(""); const was = button?.textContent;
  for (const b of document.querySelectorAll("button")) b.disabled = true;
  if (button) button.textContent = "Waiting for you to sign in…";
  try { await connect(base); adding = false; $("base").value = ""; } catch (e) { wrong(e.message); }
  if (button) button.textContent = was;
  for (const b of document.querySelectorAll("button")) b.disabled = false;
  await draw();
}

$("cloud").onclick = () => signIn(CLOUD, $("cloud"));
$("more").onclick = async () => { adding = true; await draw(); ($("cloud").hidden ? $("base") : $("cloud")).focus(); };
$("form").onsubmit = async (e) => {
  e.preventDefault(); wrong("");
  try {
    const base = cleanAddress($("base").value);
    if (!(await chrome.permissions.request({ origins: [base + "/*"] }))) throw new Error("Chrome needs your permission to reach that address");
    await signIn(base, $("go"));
  } catch (x) { wrong(x.message); }
};

// The button sends people here with an address when that JobRat wants a new sign-in.
async function again(base) {
  history.replaceState(null, "", location.pathname);
  const c = (await connections()).find((x) => x.base === base);
  if (!c) return;
  $("say").textContent = `Signing in to ${host(base)}…`;
  try {
    await passGate(base);
    await call("stats", {}).catch((e) => { if (e instanceof SignedOut) return connect(base); throw e; });
    await draw(); $("head").textContent = "Signed in"; $("say").textContent = "Go back to the job ad and press the JobRat button again.";
  } catch (e) { await draw(); wrong(e.message); }
}
await draw();
if (location.hash) await again(location.hash.slice(1));
