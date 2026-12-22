// Signing in to JobRat (OAuth with PKCE) and calling it. Only the address and the tokens are stored, on this computer.
const store = chrome.storage.local;
const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const form = (o) => ({ method: "POST", credentials: "include", body: new URLSearchParams(o) }); // with cookies, so a gate such as Cloudflare Access lets it through

export const CLOUD = "https://cloud.jobrat.app";
export class SignedOut extends Error {}
export class Gated extends Error {} // something in front, such as Cloudflare Access, wants its own sign-in first

// More than one JobRat can be connected. "current" is the address jobs are saved to.
async function state() {
  const { connections, current, connection: old } = await store.get(["connections", "current", "connection"]);
  if (!old) return { list: connections || [], current };
  await store.set({ connections: [old], current: old.base }); await store.remove("connection"); // saved by 0.2
  return { list: [old], current: old.base };
}
export const connections = async () => (await state()).list;
export const connection = async () => { const { list, current } = await state(); return list.find((c) => c.base === current) || list[0] || null; };
export const use = (base) => store.set({ current: base });
async function keep(c) {
  const { list } = await state(), i = list.findIndex((x) => x.base === c.base);
  if (i < 0) list.push(c); else list[i] = c;
  await store.set({ connections: list });
}

async function answer(r) {
  const type = r.headers.get("content-type") || "";
  if (r.type === "opaqueredirect" || ([401, 403].includes(r.status) && !type.includes("json"))) throw new Gated("Your JobRat has its own sign-in page in front");
  if (!type.includes("json")) throw new Error("That address did not answer like JobRat");
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.error || "JobRat did not answer");
  return j;
}
const reach = (base, path, o) => fetch(base + path, { credentials: "include", redirect: "manual", ...o }).catch(() => { throw new Error(`Could not reach ${base}. Check the address`); }).then(answer);
const about = (base) => reach(base, "/.well-known/oauth-authorization-server");

// Opens JobRat in a tab until the person is through the sign-in page in front of it.
export async function passGate(base) {
  try { return await about(base); } catch (e) { if (!(e instanceof Gated)) throw e; }
  if (base.startsWith("http:") && !LOCAL.test(new URL(base).host)) throw new Error("That address moves you somewhere else. Try it with https://");
  const me = await chrome.tabs.getCurrent(), tab = await chrome.tabs.create({ url: base });
  for (;;) {
    await new Promise((go) => setTimeout(go, 1000));
    const open = await chrome.tabs.get(tab.id).catch(() => null);
    const found = await about(base).catch((e) => { if (e instanceof Gated) return null; throw e; });
    if (found) { if (open) await chrome.tabs.remove(tab.id).catch(() => {}); if (me) await chrome.tabs.update(me.id, { active: true }); return found; }
    if (!open) throw new Error("The tab was closed before you signed in");
  }
}

const LOCAL = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
export function cleanAddress(typed) {
  let s = typed.trim();
  if (!s) throw new Error("Enter the address of your JobRat");
  if (!/^https?:\/\//i.test(s)) s = (LOCAL.test(s) ? "http://" : "https://") + s;
  try { return new URL(s).origin; } catch { throw new Error("That doesn't look like an address"); }
}

export async function connect(base) {
  const server = await passGate(base);
  const at = (url) => { if (new URL(url).origin !== new URL(server.issuer).origin) throw new Error("That address did not answer like JobRat"); return base + new URL(url).pathname; };
  const redirect = chrome.identity.getRedirectURL();
  const { client_id } = await reach(base, new URL(at(server.registration_endpoint)).pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "JobRat for Chrome", redirect_uris: [redirect] }) });
  const verifier = random(), state = random();
  const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const url = at(server.authorization_endpoint) + "?" + new URLSearchParams({ client_id, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state });
  const back = new URL(await chrome.identity.launchWebAuthFlow({ url, interactive: true }).catch(() => { throw new Error("The sign-in window was closed before you pressed Allow"); })).searchParams;
  if (back.get("state") !== state) throw new Error("The sign-in did not match. Try again");
  if (!back.get("code")) throw new Error("You pressed Cancel, so nothing was connected");
  const t = await fetch(at(server.token_endpoint), form({ grant_type: "authorization_code", client_id, code: back.get("code"), redirect_uri: redirect, code_verifier: verifier })).then(answer);
  await keep({ base, client_id, access: t.access_token, refresh: t.refresh_token, until: Date.now() + t.expires_in * 1000 });
  await use(base);
}

export async function disconnect(base) {
  const { list } = await state(), c = list.find((x) => x.base === base);
  await store.set({ connections: list.filter((x) => x !== c) });
  if (c?.refresh) await fetch(base + "/oauth/revoke", form({ token: c.refresh })).catch(() => {});
  await chrome.permissions.remove({ origins: [base + "/*"] }).catch(() => {}); // cloud.jobrat.app can't be given back
}

let renewing;
const renew = (c) => (renewing ||= swap(c).finally(() => { renewing = null; }));
async function swap(c) {
  const r = await fetch(c.base + "/oauth/token", { ...form({ grant_type: "refresh_token", client_id: c.client_id, refresh_token: c.refresh }), redirect: "manual" }).catch(() => { throw new Error("Could not reach JobRat. Check your connection"); });
  if (r.status === 400 && (await r.clone().json().catch(() => ({}))).error === "invalid_grant") { await keep({ base: c.base }); throw new SignedOut("You were signed out of JobRat"); }
  const t = await answer(r);
  const fresh = { ...c, access: t.access_token, refresh: t.refresh_token, until: Date.now() + t.expires_in * 1000 };
  await keep(fresh);
  return fresh;
}

export async function call(name, args) {
  let c = await connection();
  if (!c?.refresh) throw new SignedOut("You were signed out of JobRat");
  if (c.until < Date.now() + 60000) c = await renew(c);
  const ask = () => fetch(c.base + "/api/mcp", { method: "POST", credentials: "include", redirect: "manual", headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.access }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) })
    .catch(() => { throw new Error("Could not reach JobRat. Check your connection"); });
  let r = await ask();
  if (r.status === 401 && (r.headers.get("content-type") || "").includes("json")) { c = await renew(c); r = await ask(); }
  const { result, error } = await answer(r);
  const said = result?.content?.[0]?.text || error?.message || "";
  if (error || result.isError) throw new Error(said.replace(/^Error: /, ""));
  return JSON.parse(said);
}
