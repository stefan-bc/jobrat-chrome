import { greenhouse } from "./greenhouse.js";
import { connection, connections, use, call, SignedOut, Gated } from "./jobrat.js";

const $ = (id) => document.getElementById(id), form = $("job"), f = form.elements;
const STATUS = { new: ["New", "gray"], draft: ["Not applied yet", "gray"], applied: ["Applied", "blue"], interview: ["Interview", "green"], offer: ["Offer", "purple"], "offer-accepted": ["Offer accepted", "jade"], "offer-declined": ["Offer declined", "orange"],
  rejected: ["Rejected", "red"], expired: ["Expired", "gray"], archived: ["Archived", "gray"], withdrawn: ["Withdrawn", "amber"] };
let base, job;

const only = (id) => { for (const x of ["reading", "empty", "job", "after"]) $(x).hidden = x !== id; };
function chip(text, { icon, tone } = {}) {
  const c = document.createElement("span"), t = document.createElement("span");
  c.className = tone ? "chip tone" : "chip"; if (tone) c.style.setProperty("--tone", `var(--${tone})`);
  if (icon) c.innerHTML = `<svg aria-hidden="true"><use href="icons/ui.svg#${icon}"/></svg>`;
  t.textContent = text; t.title = text; c.append(t);
  return c;
}
function empty(head, text) { $("emptyHead").textContent = head; $("say").textContent = text; only("empty"); }
const options = (hash = "") => { chrome.tabs.create({ url: chrome.runtime.getURL("connect.html") + hash }); window.close(); };
function mustConnect(head, text) { empty(head, text); $("connect").hidden = false; $("connect").focus(); }
const needsSignIn = (e) => e instanceof SignedOut || e instanceof Gated;
function signedOut() {
  mustConnect("Sign in again", `${new URL(base).host} wants you to sign in before it saves this job.`);
  $("connect").textContent = "Sign in"; $("connect").onclick = () => options("#" + base);
}
function done(id, head, status) {
  $("doneHead").textContent = head; $("doneSay").textContent = [f.title.value, f.company.value].filter(Boolean).join(" · ");
  $("doneChips").replaceChildren(...(status ? [chip(...(([l, tone]) => [l, { tone }])(STATUS[status] || [status, "gray"]))] : []));
  $("see").href = `${base}/#jobs/job/${id}`; only("after"); $("see").focus();
}
$("connect").onclick = $("settings").onclick = () => options();

function preview() { // the card follows what is typed
  const [title, company] = [f.title.value.trim(), f.company.value.trim()];
  $("title").textContent = title || "No job title yet"; $("company").textContent = company || "No company yet";
  const pic = job.logo && company === job.company && Object.assign(new Image(), { src: job.logo, alt: "", onerror() { this.remove(); $("tile").textContent = (company || title || "?")[0].toUpperCase(); } });
  if (pic) $("tile").replaceChildren(pic); else $("tile").textContent = (company || title || "?")[0].toUpperCase();
  $("tile").classList.toggle("pic", !!pic);
  $("tile").style.setProperty("--tone", job.source === "LinkedIn" ? "var(--linkedin)" : "var(--blue)");
  $("chips").replaceChildren(...[
    job.source && chip(job.source, { tone: job.source === "LinkedIn" ? "linkedin" : "blue" }),
    f.location.value.trim() && chip(f.location.value.trim(), { icon: "map-pin" }), f.salary.value.trim() && chip(f.salary.value.trim(), { icon: "banknote" }),
    job.workplaceType && job.workplaceType.toLowerCase() !== f.location.value.trim().toLowerCase() && chip(job.workplaceType, { icon: "house" }), job.jobType && chip(job.jobType, { icon: "clock" }),
  ].filter(Boolean));
}
form.oninput = preview;

async function start() {
  const c = await connection();
  if (!c) return mustConnect("Save jobs with one press", "Connect the extension to your JobRat once. After that, press this button on any job ad.");
  const all = await connections();
  $("which").replaceChildren(...all.map((x) => new Option(new URL(x.base).host, x.base, false, x.base === c.base))); $("to").hidden = all.length < 2;
  point(c.base);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    [{ result: job }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readJob });
  } catch { return empty("This page can't be read", "Chrome doesn't let extensions read it. Open a job ad and press the button again."); }
  if (job?.greenhouse) job = await greenhouse(job);
  if (!job || job.none) return empty("No job open here", "Open a job ad, wait until you can see its text, then press the button again.");
  for (const k of ["title", "company", "location", "salary", "description"]) f[k].value = job[k] || "";
  preview(); only("job");
  const missing = ["title", "company", "description"].find((k) => !f[k].value.trim());
  if (missing) { $("edit").open = true; f[missing].focus(); if (missing === "description") wrong("The text of the ad wasn't found. You can paste it in", "amber"); } else $("save").focus();
  await check();
}

function point(to) { base = to; $("open").href = base; $("open").hidden = false; }
$("which").onchange = async (e) => { point(e.target.value); wrong(""); await use(base); await check(); };

async function check() { // the form is usable while this runs
  const asked = base;
  try {
    const { matches } = await call("find_job", { jobUrl: job.url, ...(job.company && job.title && { company: job.company, jobTitle: job.title }) });
    const m = matches[0];
    if (m && asked === base) done(m.id || m.jobId, "Already in JobRat", m.status);
  } catch (e) { if (asked !== base) return; if (needsSignIn(e)) signedOut(); else wrong(e.message); }
}

function wrong(text, tone = "red") { $("wrong").lastElementChild.textContent = text && text + "."; $("wrong").style.setProperty("--tone", `var(--${tone})`); $("wrong").hidden = !text; }

form.onsubmit = async (e) => {
  e.preventDefault(); wrong("");
  const v = Object.fromEntries(new FormData(form)), missing = ["title", "company"].find((k) => !v[k].trim());
  for (const k of ["title", "company"]) f[k].setAttribute("aria-invalid", k === missing);
  if (missing) { wrong(missing === "title" ? "Enter the job title" : "Enter the company"); $("edit").open = true; return f[missing].focus(); }
  $("save").disabled = true; $("save").textContent = "Saving…";
  try {
    const r = await call("add_job", { jobTitle: v.title.trim(), company: v.company.trim(), location: v.location.trim(), salaryRange: v.salary.trim(), status: v.status, jobDescription: v.description.trim() || "N/A",
      jobUrl: job.url, source: job.source, ...(job.workplaceType && { workplaceType: job.workplaceType }), ...(job.jobType && { jobType: job.jobType }) });
    if (r.result === "duplicate") done(r.matches[0].id || r.matches[0].jobId, "Already in JobRat", r.matches[0].status); else done(r.jobId, "Saved", v.status);
  } catch (x) { if (needsSignIn(x)) signedOut(); else wrong(x.message); }
  $("save").disabled = false; $("save").textContent = "Save to JobRat";
};
start().catch((e) => empty("That didn't work", e.message + "."));
