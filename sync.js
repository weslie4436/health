// 雲端同步：資料在這台裝置上用鑰匙加密（AES-GCM）後才上傳，雲端只存亂碼。
// 鑰匙放在網址的 # 後面（瀏覽器不會把這段送給任何伺服器）與這台的 localStorage。
// 這台另外留一份「上次同步的內容」（BASE）：跟現在的不同就是有未上傳的變動，合併時也靠它分辨新增與刪除。
import { mergeDb, same } from "./core.js?v=24";

const ORIGIN = "https://health-sync.piggybank-vault.workers.dev";
const K = "health.key", M = "health.sync", BASE = "health.base";
const te = new TextEncoder(), td = new TextDecoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = s => crypto.subtle.digest("SHA-256", te.encode(s));
const toB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let key = null, ids = null, hooks = null, status = "off", timer = null, chain = Promise.resolve();
const rev = () => (read(M) || {}).rev || 0;
const synced = (r, content) => { localStorage.setItem(BASE, content); localStorage.setItem(M, JSON.stringify({ rev: r })); };
const dirty = () => !same(hooks.get(), read(BASE) || {});
const say = s => { status = s; hooks && hooks.onStatus(s); };

async function derive(k) {
  return { id: hex(await sha("id:" + k)), w: hex(await sha("write:" + k)),
    aes: await crypto.subtle.importKey("raw", await sha("enc:" + k), "AES-GCM", false, ["encrypt", "decrypt"]) };
}
async function seal(text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, ids.aes, te.encode(text)));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return toB64(out);
}
async function open(b64) {
  const raw = fromB64(b64);
  return td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.subarray(0, 12) }, ids.aes, raw.subarray(12)));
}
const url = () => `${ORIGIN}/v1/${ids.id}`;

async function adopt(r, body) {
  const text = await open(body), remote = JSON.parse(text);
  // 版號倒退代表雲端被清過或還原過：基準不可信，當成兩份獨立資料取聯集，寧可多留不刪
  const base = r >= rev() ? read(BASE) || {} : {};
  const local = hooks.get(), next = mergeDb(base, local, remote);
  if (!same(next, local)) hooks.set(next);
  synced(r, text);
}
async function push(tries = 3) {
  const text = JSON.stringify(hooks.get()); // 上傳途中又改的，下一輪再送
  const r = await fetch(url(), { method: "PUT", headers: { "Content-Type": "application/json", "X-Write": ids.w },
    body: JSON.stringify({ base: rev(), body: await seal(text) }) });
  if (r.status === 409 && tries) {
    const c = await r.json();
    c.body ? await adopt(c.rev, c.body) : synced(0, "{}");
    return dirty() ? push(tries - 1) : undefined;
  }
  if (!r.ok) throw new Error("put " + r.status);
  synced((await r.json()).rev, text);
}
async function pull() {
  const r = await fetch(url(), { cache: "no-store" });
  if (r.status === 404) { synced(0, "{}"); return push(); }
  if (!r.ok) throw new Error("get " + r.status);
  const c = await r.json();
  if (c.rev > rev() || localStorage.getItem(BASE) === null) await adopt(c.rev, c.body); // 比這台舊的一律不收
  if (dirty()) await push();
}
// 一次只跑一個，失敗就標成離線，下次變動或切回前景再試
const run = fn => (chain = chain.then(async () => {
  if (!ids) return;
  say("syncing");
  try { await fn(); say("ok"); } catch { say("offline"); }
}));

// 舊版（v23 以前）只記「有沒有變動」、沒有基準：沒變動時，現在的內容就是上次同步的內容
function upgrade() {
  const m = read(M);
  if (localStorage.getItem(BASE) !== null || !m || !("dirty" in m)) return;
  if (!m.dirty && m.rev) synced(m.rev, JSON.stringify(hooks.get()));
}

export const sync = {
  get status() { return status; },
  get on() { return !!key; },
  get link() { return key ? location.origin + location.pathname + "#k=" + key : ""; },
  async start(h) {
    hooks = h;
    if (!window.crypto || !crypto.subtle) return say("unsupported");
    const fromHash = (location.hash.match(/k=([A-Za-z0-9_-]{20,})/) || [])[1], saved = localStorage.getItem(K);
    if (fromHash && fromHash !== saved) { localStorage.setItem(K, fromHash); localStorage.removeItem(BASE); localStorage.removeItem(M); }
    key = fromHash || saved;
    if (!key) return say("off");
    if (!fromHash) history.replaceState(null, "", "#k=" + key); // 網址帶著鑰匙，加到主畫面或存書籤才會連到同一份
    upgrade();
    ids = await derive(key);
    run(pull);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) run(pull); });
  },
  async enable() {
    if (key || !crypto.subtle) return;
    key = toB64(crypto.getRandomValues(new Uint8Array(24))).replace(/\+/g, "-").replace(/\//g, "_");
    localStorage.setItem(K, key);
    history.replaceState(null, "", "#k=" + key);
    ids = await derive(key);
    return run(pull);
  },
  changed() {
    if (!key) return;
    clearTimeout(timer); timer = setTimeout(() => run(() => (dirty() ? push() : undefined)), 1200);
  },
  now() { return run(pull); },
  // 要經過自己雲端服務轉交的請求（拍照估算）。要先開啟雲端同步。
  async relay(path, data) {
    if (!key) throw new Error("no_sync");
    await run(() => (rev() && !dirty() ? undefined : pull()));
    const r = await fetch(url() + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Write": ids.w }, body: JSON.stringify(data) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || "http " + r.status);
    return out;
  },
};
