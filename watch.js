// Garmin 手錶：連接、定時更新、歷史補齊、各頁要用的畫面片段。
// 金鑰跟紀錄放在一起（加密同步）；手錶資料只快取在這台裝置，不進雲端，需要時再向 Garmin 要。
import { addDays, avg, gap, r1 } from "./core.js?v=26";
import { db, dayData, save, state, todayIso } from "./store.js?v=26";
import { sync } from "./sync.js?v=26";
import { $, digits, esc, refreshView, render, sfx, toast, view } from "./ui.js?v=26";
import { PATHS, applyActs, parseActs, parseDays, parseHeart, parseHrv, parseSleep, parseToday, series } from "./watch-data.js?v=26";

const TOKEN = "health.watch.token", CACHE = "health.watch";
const EVERY = 5 * 60e3, HOLD = 30 * 60e3, PACE = 3000; // 更新間隔、被擋後停多久、補歷史時每筆間隔
const MSG = { garmin_auth: "金鑰無效或已過期，請重新產生一把", garmin_denied: "Garmin 拒絕了這次讀取，跟我說一聲", garmin_key: "這看起來不是完整的金鑰", garmin_busy: "Garmin 要求放慢，半小時後再試", garmin_down: "Garmin 暫時連不上，稍後再試",
  no_sync: "要先開啟雲端同步（頁面最下面）", forbidden: "雲端還沒有你的資料，等同步完成再試" };
const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const fresh = () => ({ at: 0, today: null, heart: [], days: {}, sleep: {}, hrv: {}, acts: [], got: {}, until: 0, hold: 0, error: "" });
let c = { ...fresh(), ...read(CACHE) }, busy = false, tried = 0, filling = "", span = 30;
const keep = () => localStorage.setItem(CACHE, JSON.stringify(c));
const key = () => (db.garmin || {}).key;
const pause = ms => new Promise(ok => setTimeout(ok, ms));

// ---------- 連線 ----------
async function token(k = key()) {
  const t = read(TOKEN);
  if (t.v && t.k === k.slice(-6) && t.until > Date.now()) return t.v;
  const v = (await sync.relay("/garmin/token", { key: k })).token;
  let exp = Date.now() + 20 * 3600e3;
  try { exp = JSON.parse(atob(v.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000; } catch {}
  localStorage.setItem(TOKEN, JSON.stringify({ v, k: k.slice(-6), until: exp - 3600e3 }));
  return v;
}
async function get(path) {
  try { return await sync.relay("/garmin/get", { token: await token(), path }); }
  catch (e) { // 通行碼可能提早失效：換一次新的再試
    if (e.message !== "garmin_auth" || !localStorage.getItem(TOKEN)) throw e;
    localStorage.removeItem(TOKEN);
    return sync.relay("/garmin/get", { token: await token(), path });
  }
}
function fail(e) {
  c.error = MSG[e.message] || "手錶資料讀取失敗，稍後再試";
  if (["garmin_busy", "garmin_auth", "garmin_denied"].includes(e.message)) c.hold = Date.now() + HOLD;
  keep(); refreshView();
}

// ---------- 更新今天 ----------
export async function refreshWatch(force) {
  if (!key() || busy || document.hidden || c.hold > Date.now() || (!force && Date.now() - Math.max(c.at, tried) < EVERY)) return;
  busy = true; tried = Date.now(); refreshView();
  const t = todayIso(), week = addDays(t, -6);
  try {
    c.today = parseToday(await get(PATHS.today(t)));
    c.heart = parseHeart(await get(PATHS.heart(t)));
    const until = Math.max(c.today && c.today.sync || 0, c.heart.length ? c.heart[c.heart.length - 1][0] : 0);
    if (until - c.until > 20 * 3600e3) rewind(); // 隔很久才又同步：中間那段現在補得到了
    c.until = Math.max(c.until, until);
    Object.assign(c.sleep, parseSleep(await get(PATHS.sleep(week, t)))); // 要在退回範圍之後，不然會誤以為中間都有了
    c.acts = parseActs(await get(PATHS.acts(week, t)));
    if (applyActs(c.acts, dayData)) { save(); toast("手錶記到的運動已勾選"); }
    c.at = Date.now(); c.error = ""; keep();
  } catch (e) { fail(e); }
  busy = false; refreshView();
  if (!c.error) fillHistory();
}

// ---------- 補歷史 ----------
const KINDS = [["days", 365, PATHS.days, parseDays], ["sleep", 31, PATHS.sleep, parseSleep], ["hrv", 28, PATHS.hrv, parseHrv]];
// 還缺哪幾段（新的先補）。got[kind] = { from, to }：已經有的範圍；最近 3 天手錶可能還會補傳，所以再要一次
function missing(days) {
  const t = todayIso(), out = [];
  for (const [kind, max] of KINDS) {
    const start = addDays(t, 1 - (kind === "days" ? 364 : days)); // 每日總覽一次就能要一整年
    const g = c.got[kind];
    // 往後補從舊到新、往前補從新到舊：每次都接著已有的範圍，中途斷掉也不會留洞
    if (g && g.to < t) for (let a = addDays(g.to, -3); a <= t; a = addDays(a, max)) { const b = addDays(a, max - 1); out.push([kind, a, b > t ? t : b]); }
    for (let b = g ? addDays(g.from, -1) : t; b >= start; b = addDays(b, -max)) { const a = addDays(b, 1 - max); out.push([kind, a < start ? start : a, b]); }
  }
  return out;
}
const newest = kind => Object.keys(c[kind]).sort().pop();
// 把「已經有的範圍」退回到真的有資料的最後一天，後面的重新要
function rewind() {
  for (const [kind] of KINDS) { const g = c.got[kind], last = newest(kind); if (!g) continue; if (!last || last < g.from) delete c.got[kind]; else if (last < g.to) g.to = last; }
}
async function fillHistory() {
  if (!key() || filling || c.hold > Date.now()) return;
  for (let list = missing(span), n = list.length, i = 0; list.length; list = missing(span)) {
    const [kind, a, b] = list[0], [, , path, parse] = KINDS.find(k => k[0] === kind);
    filling = `補歷史資料中 ${Math.min(++i, n)}／${n}`; refreshView();
    try { Object.assign(c[kind], parse(await get(path(a, b)))); } catch (e) { filling = ""; return fail(e); }
    const g = c.got[kind]; c.got[kind] = { from: g && g.from < a ? g.from : a, to: g && g.to > b ? g.to : b }; keep();
    if (i > 60) break; // 保險：算錯範圍也不會無止盡地問
    if (missing(span).length) await pause(PACE);
  }
  filling = ""; refreshView();
}

// ---------- 各頁的片段 ----------
// 最後一天有資料的日期與隔了幾天
function lastSeen() { const d = newest("days"); return d ? { d, n: gap(d, todayIso()) } : null; }
const silent = () => { const s = lastSeen(); return s && s.n > 1 ? `手錶 ${s.n} 天沒同步了（最後 ${md(s.d)}）` : ""; };
export const nights = () => c.sleep; // { 起床日: { h, from, to, score } }
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const nf = n => Math.round(n).toLocaleString("en-US");
const cell = (name, v, sub = "") => `<div><small>${name}</small>${digits(v ?? "–", 2)}<span class="sr">${v ?? "沒有資料"}</span><small>${sub}</small></div>`;

export function watchToday(day) {
  if (!key()) return "";
  const now = day === todayIso(), x = now ? c.today && c.today.date === day ? c.today : {} : c.days[day], h = c.heart[c.heart.length - 1];
  if (!x) return "";
  const beat = now && h && todayIso() === dayOfMs(h[0]) ? h : null;
  return `<section class="watch" aria-label="手錶">
    ${now ? cell("心率", beat && beat[1], beat ? hm(beat[0]) : "") : cell("靜止心率", x.rhr)}
    ${cell("身體能量", x.battery, now ? "" : "最高")}
    ${cell("步數", x.steps == null ? null : nf(x.steps))}
    ${cell("總消耗", x.kcal && nf(x.kcal), "大卡")}
    ${now ? `<p><span>${busy ? "更新中…" : c.error ? esc(c.error) : c.until && dayOfMs(c.until) === day ? `資料到 ${hm(c.until)}${x.rhr ? `・靜止心率 ${x.rhr}` : ""}${x.stress ? `・壓力 ${x.stress}` : ""}` : silent() || "今天還沒有手錶資料"}</span><button data-watch="refresh">更新</button></p>` : ""}
  </section>`;
}
const dayOfMs = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// 今天還沒過完，累計型的數字不放進趨勢與平均
const past = k => d => (d < todayIso() ? (c.days[d] || {})[k] : null);
const METRICS = [["sleep", "睡眠", "小時", d => (c.sleep[d] || {}).h, 1], ["rhr", "靜止心率", "下／分", d => (c.days[d] || {}).rhr, 0], ["hrv", "心率變異 HRV", "毫秒", d => c.hrv[d], 0],
  ["battery", "身體能量最高", "", past("battery"), 0], ["stress", "壓力", "", past("stress"), 0], ["steps", "步數", "步", past("steps"), 0], ["kcal", "總消耗", "大卡", past("kcal"), 0]];
const fmt = (v, dp) => (dp ? r1(v).toFixed(1) : nf(v));
const md = d => +d.slice(5, 7) + "/" + +d.slice(8);
const plots = {}; // 手指滑過時要讀的點
// 一條線：缺資料的地方斷開，不連過去
function line(id, pts, x) {
  const vals = pts.filter(p => p.v != null).map(p => p.v), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || 1) * 0.12;
  const y = v => 40 - ((v - lo + pad) / (hi - lo + pad * 2)) * 36;
  let run = [], runs = [];
  pts.forEach((p, i) => { if (p.v == null) { run.length && runs.push(run); run = []; } else run.push(`${x(p, i).toFixed(1)},${y(p.v).toFixed(1)}`); }); run.length && runs.push(run);
  plots[id] = pts.map((p, i) => ({ ...p, x: x(p, i) / 300 }));
  return `<div class="plot" data-plot="${id}"><svg viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true">${runs.map(r => `<polyline points="${r.length > 1 ? r.join(" ") : r[0] + " " + r[0]}"/>`).join("")}</svg><i hidden></i></div>`;
}
function trendRow([id, name, unit, of, dp]) {
  const pts = series(of, todayIso(), span, addDays), vals = pts.filter(p => p.v != null).map(p => p.v);
  if (!vals.length) return "";
  const base = `<b class="num">${fmt(avg(vals), dp)}</b> ${unit}<small>平均・${fmt(Math.min(...vals), dp)}–${fmt(Math.max(...vals), dp)}</small>`;
  return `<div class="trend"><div class="th"><span>${name}</span><span class="read" data-dp="${dp}" data-unit="${unit}">${base}</span></div>${line(id, pts, (p, i) => 3 + (i / Math.max(1, pts.length - 1)) * 294)}</div>`;
}
function heartRow() {
  if (c.heart.length < 2 || dayOfMs(c.heart[c.heart.length - 1][0]) !== todayIso()) return "";
  const start = new Date(todayIso() + "T00:00").getTime(), pts = [];
  c.heart.forEach(([t, v], i) => { if (i && t - c.heart[i - 1][0] > 15 * 60e3) pts.push({ t: t - 1, v: null }); pts.push({ t, v, d: hm(t) }); });
  const v = c.heart.map(h => h[1]);
  return `<div class="trend"><div class="th"><span>今天心率</span><span class="read" data-dp="0" data-unit="下／分"><b class="num">${v[v.length - 1]}</b> 下／分<small>今天 ${Math.min(...v)}–${Math.max(...v)}</small></span></div>${line("heart", pts, p => 3 + ((p.t - start) / 864e5) * 294)}<div class="ax"><span>0 時</span><span>12 時</span><span>24 時</span></div></div>`;
}
function table() {
  const cols = METRICS.map(m => [m, series(m[3], todayIso(), span, addDays)]).filter(([, p]) => p.some(x => x.v != null));
  if (!cols.length) return "";
  const rows = cols[0][1].map((p, i) => [p.d, cols.map(([m, s]) => (s[i].v == null ? "–" : fmt(s[i].v, m[4])))]).filter(r => r[1].some(v => v !== "–")).reverse();
  return `<details class="own"><summary>${span > 60 ? "每週平均" : "每日"}數字</summary><div class="tbl"><table><tr><th>日期</th>${cols.map(([m]) => `<th>${m[1]}</th>`).join("")}</tr>${rows.map(([d, v]) => `<tr><td>${md(d)}</td>${v.map(x => `<td>${x}</td>`).join("")}</tr>`).join("")}</table></div></details>`;
}
export function watchBody() {
  if (!key()) return `<h2>Garmin 手錶</h2><form class="connect" data-form="garmin">
      <ol><li>打開 <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">Garmin 的金鑰頁</a>，登入你的帳號</li><li>按 Create Key，期限選一年</li><li>金鑰只會顯示一次，複製後貼到這裡</li></ol>
      <label>Garmin 金鑰<input name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label><button class="primary">連接</button>
      <p class="src">金鑰會跟你的紀錄一起加密保存，只用來讀取，不會改動 Garmin 上的資料</p></form>`;
  const rows = heartRow() + METRICS.map(trendRow).join("");
  return `<h2>手錶趨勢</h2><div class="spans" role="group" aria-label="期間">${[[7, "7 天"], [30, "30 天"], [364, "一年"]].map(([n, t]) => `<button data-watch="span" data-n="${n}" aria-pressed="${n === span}" class="${n === span ? "on" : ""}">${t}</button>`).join("")}</div>
    ${rows || `<p class="empty">${busy || filling ? "讀取中…" : esc(c.error) || (silent() ? silent() + "。用 Garmin App 同步後會自動補上；按「一年」看之前的" : "這段時間沒有手錶資料")}</p>`}${table()}
    <p class="src">${filling || (rows && c.error ? esc(c.error) : `${span > 60 ? "每點是 7 天平均。" : ""}手指在線上滑動可看數值`)}　<button data-watch="off">中斷 Garmin</button></p>`;
}

const MOVE = { BENCH_PRESS: "臥推", SHOULDER_PRESS: "肩推", ROW: "划船", PULL_UP: "引體向上／下拉", SQUAT: "深蹲／腿推", DEADLIFT: "硬舉", LUNGE: "弓箭步", LEG_CURL: "腿後勾", LEG_RAISE: "抬腿", CALF_RAISE: "提踵", HIP_RAISE: "臀推",
  CRUNCH: "捲腹", SIT_UP: "仰臥起坐", PLANK: "棒式", CORE: "核心", CURL: "彎舉", TRICEPS_EXTENSION: "三頭伸展", LATERAL_RAISE: "側平舉", FLYE: "飛鳥", PUSH_UP: "伏地挺身", SHRUG: "聳肩", CARDIO: "有氧", UNKNOWN: "未辨識動作" };
export function watchActs() {
  if (!key() || !c.acts.length) return "";
  return `<h2>手錶記到的運動・近 7 天</h2><ul class="rows">${c.acts.map(a => `<li style="padding-left:14px"><div class="what"><b>${esc(a.name)}</b><small>${md(a.d)} ${a.t || ""}・${a.min} 分${a.hr ? `・平均心率 ${a.hr}` : ""}</small>
    ${a.sets.map(s => `<small>${esc(MOVE[s.n] || s.n.toLowerCase().replace(/_/g, " ") || "未辨識動作")}：${s.sets} 組、共 ${s.reps} 下${s.kg ? `、最重 ${s.kg} kg` : ""}</small>`).join("")}</div><div class="gain num" style="width:auto">${a.kcal} 大卡</div></li>`).join("")}</ul>`;
}

// ---------- 操作 ----------
view.addEventListener("click", e => {
  const b = e.target.closest("[data-watch]"); if (!b) return;
  const act = b.dataset.watch;
  if (act === "refresh") c.hold > Date.now() ? toast(c.error) : refreshWatch(true);
  if (act === "span") { span = +b.dataset.n; sfx.tab(); render(); fillHistory(); }
  if (act === "off" && confirm("中斷後要重新產生一把金鑰才能再連。要中斷嗎？")) { delete db.garmin; localStorage.removeItem(TOKEN); c = fresh(); keep(); save(); render(); toast("已中斷 Garmin"); }
});
view.addEventListener("submit", async e => {
  if (e.target.dataset.form !== "garmin") return;
  e.preventDefault();
  const btn = e.target.querySelector("button"), k = e.target.elements.key.value.trim();
  if (!sync.on) return toast(MSG.no_sync);
  btn.disabled = true; btn.textContent = "連接中…";
  try { await token(k); } catch (err) { sfx.no(); btn.disabled = false; btn.textContent = "連接"; return toast(MSG[err.message] || "連接失敗，請再試一次"); }
  db.garmin = { key: k, at: todayIso() }; c = fresh(); keep(); save(); render(); sfx.ok(); toast("已連接 Garmin");
  refreshWatch(true);
});
function scrub(e) {
  const p = e.target.closest && e.target.closest("[data-plot]"); if (!p) return;
  const r = p.getBoundingClientRect(), at = (e.clientX - r.left) / r.width;
  const best = plots[p.dataset.plot].filter(q => q.v != null).reduce((a, b) => (Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a));
  const out = p.parentNode.querySelector(".read"), mark = p.querySelector("i");
  out.innerHTML = `<b class="num">${fmt(best.v, +out.dataset.dp)}</b> ${out.dataset.unit}<small>${best.t ? best.d : md(best.d) + (span > 60 ? " 起一週" : "")}</small>`;
  mark.hidden = false; mark.style.left = best.x * 100 + "%";
}
view.addEventListener("pointermove", scrub); view.addEventListener("pointerdown", scrub);

export function startWatch() {
  refreshWatch();
  setInterval(refreshWatch, 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshWatch(); });
  document.querySelector(".tabs").addEventListener("click", e => { if (e.target.dataset.tab === "body") fillHistory(); });
}
