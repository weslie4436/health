// 雲端同步：資料在這台裝置上用鑰匙加密（AES-GCM）後才上傳，雲端只存亂碼。
// 鑰匙放在網址的 # 後面（瀏覽器不會把這段送給任何伺服器）與這台的 localStorage。
// 用法：SYNC.start({ get, set, merge, onStatus })；資料有變動時呼叫 SYNC.changed()。
(() => {
  const ORIGIN = "https://health-sync.piggybank-vault.workers.dev";
  const K = "health.key", M = "health.sync";
  const te = new TextEncoder(), td = new TextDecoder();
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
  const sha = s => crypto.subtle.digest("SHA-256", te.encode(s));
  const toB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  let key = null, ids = null, hooks = null, status = "off", timer = null, chain = Promise.resolve();
  const meta = () => { try { return JSON.parse(localStorage.getItem(M)) || { rev: 0, dirty: false }; } catch { return { rev: 0, dirty: false }; } };
  const setMeta = m => localStorage.setItem(M, JSON.stringify(m));
  const say = s => { status = s; hooks && hooks.onStatus && hooks.onStatus(s); };

  async function derive(k) {
    return { id: hex(await sha("id:" + k)), w: hex(await sha("write:" + k)),
      aes: await crypto.subtle.importKey("raw", await sha("enc:" + k), "AES-GCM", false, ["encrypt", "decrypt"]) };
  }
  async function seal(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, ids.aes, te.encode(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return toB64(out);
  }
  async function open(b64) {
    const raw = fromB64(b64);
    return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.subarray(0, 12) }, ids.aes, raw.subarray(12))));
  }
  const url = () => `${ORIGIN}/v1/${ids.id}`;

  // 雲端比這台新：這台沒有未上傳的變動就直接採用，有的話先合併
  async function adopt(rev, body) {
    const remote = await open(body), m = meta();
    hooks.set(m.dirty ? hooks.merge(hooks.get(), remote) : remote);
    setMeta({ rev, dirty: m.dirty });
  }
  async function push() {
    const m = meta();
    const r = await fetch(url(), { method: "PUT", headers: { "Content-Type": "application/json", "X-Write": ids.w },
      body: JSON.stringify({ base: m.rev, body: await seal(hooks.get()) }) });
    if (r.status === 409) { const c = await r.json(); setMeta({ rev: m.rev, dirty: true }); if (c.body) await adopt(c.rev, c.body); else setMeta({ rev: 0, dirty: true }); return push(); }
    if (!r.ok) throw new Error("put " + r.status);
    setMeta({ rev: (await r.json()).rev, dirty: false });
  }
  async function pull() {
    const r = await fetch(url(), { cache: "no-store" });
    if (r.status === 404) { setMeta({ rev: 0, dirty: true }); return push(); }
    if (!r.ok) throw new Error("get " + r.status);
    const c = await r.json();
    if (c.rev !== meta().rev) await adopt(c.rev, c.body);
    if (meta().dirty) await push();
  }
  // 一次只跑一個，失敗就標成離線，下次變動或切回前景再試
  const run = fn => (chain = chain.then(async () => {
    if (!ids) return;
    say("syncing");
    try { await fn(); say("ok"); } catch (e) { say("offline"); }
  }));

  window.SYNC = {
    get status() { return status; },
    get on() { return !!key; },
    get link() { return key ? location.origin + location.pathname + "#k=" + key : ""; },
    async start(h) {
      hooks = h;
      if (!window.crypto || !crypto.subtle) return say("unsupported");
      const fromHash = (location.hash.match(/k=([A-Za-z0-9_-]{20,})/) || [])[1], saved = localStorage.getItem(K);
      if (fromHash && fromHash !== saved) { localStorage.setItem(K, fromHash); setMeta({ rev: 0, dirty: !!h.hasData() }); }
      key = fromHash || saved;
      if (!key) return say("off");
      if (!fromHash) history.replaceState(null, "", "#k=" + key); // 網址帶著鑰匙，加到主畫面或存書籤才會連到同一份
      ids = await derive(key);
      run(pull);
      document.addEventListener("visibilitychange", () => { if (!document.hidden) run(pull); });
    },
    async enable() {
      if (key || !crypto.subtle) return;
      key = toB64(crypto.getRandomValues(new Uint8Array(24))).replace(/\+/g, "-").replace(/\//g, "_");
      localStorage.setItem(K, key); setMeta({ rev: 0, dirty: true });
      history.replaceState(null, "", "#k=" + key);
      ids = await derive(key);
      return run(pull);
    },
    changed() {
      if (!key) return;
      const m = meta(); if (!m.dirty) setMeta({ rev: m.rev, dirty: true });
      clearTimeout(timer); timer = setTimeout(() => run(push), 1200);
    },
    now() { return run(pull); },
    // 拍照估算：照片交給自己的雲端服務轉給 AI（照片不儲存）。要先開啟雲端同步。
    async estimate(mime, image) {
      if (!key) throw new Error("no_sync");
      await run(meta().dirty ? push : pull);
      const r = await fetch(url() + "/estimate", { method: "POST", headers: { "Content-Type": "application/json", "X-Write": ids.w }, body: JSON.stringify({ mime, image }) });
      const out = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(out.error || "http " + r.status);
      return out;
    },
  };
})();
