// 計算規則：不碰畫面、不碰儲存。網頁、tools/read.mjs、測試共用這一份。
export const r0 = n => Math.round(n);
export const r1 = n => Math.round(n * 10) / 10;

export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d, n) => { const x = new Date(d + "T00:00"); x.setDate(x.getDate() + n); return iso(x); };
export const gap = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
export const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

// 重訓日／休息日只看那天有沒有勾重訓（訓練頁記一組會自動勾）
export const modeOf = dd => (dd && dd.act && dd.act.lift ? "train" : "rest");
export const defaultQty = (f, mode) => (f.defBy ? f.defBy[mode] : f.def) || 1;

export function totals(dd, byId) {
  const t = { kcal: 0, p: 0, f: 0, c: 0, na: 0, caf: 0 };
  for (const [id, q] of Object.entries((dd && dd.items) || {})) if (byId[id]) for (const k in t) t[k] += (byId[id][k] || 0) * q;
  return t;
}

// 上床時間 → 睡眠時數（中午以後算前一晚，凌晨算當天）
const mins = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export function sleepH(bed, wake) {
  if (!bed) return null;
  const b = mins(bed), w = mins(wake), h = (b >= 720 ? w + 1440 - b : w - b) / 60;
  return h > 0 ? h : null;
}

// 該日期所在週（週一起算）做了幾次
export function weekCount(days, k, d) {
  const dow = (new Date(d + "T00:00").getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => days[addDays(d, i - dow)]).filter(x => x && x.act && x.act[k]).length;
}

// 重訓：最近一次和 2–4 週前比（Epley 換算）。1 進步、-1 退步、0 持平、null 還沒得比
const e1rm = s => s.kg * (1 + s.reps / 30);
export function trend(sets) {
  if (!sets.length) return null;
  const best = {}; for (const s of sets) best[s.d] = Math.max(best[s.d] || 0, e1rm(s));
  const dates = Object.keys(best).sort(), L = dates[dates.length - 1];
  const refs = dates.filter(d => gap(d, L) >= 14 && gap(d, L) <= 28).map(d => best[d]);
  if (!refs.length) return null;
  const r = best[L] / Math.max(...refs);
  return r > 1.01 ? 1 : r < 0.99 ? -1 : 0;
}

// 兩週檢查的門檻：腰圍變化（cm）、體重每週掉太快（kg）、兩筆腰圍至少隔幾天
export const RULE = { waist: 0.5, fast: 1, days: 10 };
// nights：手錶量到的睡眠 { 起床日: { h } }，有就用，沒有才用手填的上床時間推算
export function bodyStats(db, today, wake, nights = {}) {
  const asc = [...db.body].sort((a, b) => (a.d < b.d ? -1 : 1));
  const wIn = (from, to) => asc.filter(e => e.w && gap(e.d, today) >= from && gap(e.d, today) <= to).map(e => e.w);
  const wk = wIn(0, 6), prev = wIn(7, 13), waists = asc.filter(e => e.waist), last = waists[waists.length - 1];
  const ref = last && [...waists].reverse().find(e => gap(e.d, last.d) >= RULE.days);
  const beds = Array.from({ length: 7 }, (_, i) => (nights[addDays(today, -i)] || {}).h || sleepH((db.days[addDays(today, -1 - i)] || {}).bed, wake)).filter(Boolean);
  let verdict = null;
  if (last && ref) {
    const dW = last.waist - ref.waist, a1 = avg(wk), a0 = avg(prev), txt = `腰圍 ${dW > 0 ? "+" : ""}${r1(dW)} cm（${gap(ref.d, last.d)} 天）`;
    verdict = a1 != null && a0 != null && a0 - a1 > RULE.fast ? [`${txt}，體重掉太快`, "每天加半碗飯"]
      : dW <= -RULE.waist ? [txt, "照做，不用改"]
      : dW < RULE.waist ? [`${txt}，沒有變化`, "每天減半碗飯"]
      : [txt, "每天減一碗飯，留意含糖飲食與宵夜"];
  }
  return { asc, wk, waists, last, beds, verdict };
}
// 同一天分次量（早上體重、晚上腰圍）要留著先前那一項
export function addBody(body, d, w, waist) {
  const old = body.find(e => e.d === d) || {};
  return body.filter(e => e.d !== d).concat({ d, w: w ?? old.w ?? null, waist: waist ?? old.waist ?? null });
}

// ---------- 兩台裝置的合併：拿「上次同步的內容」當基準，三方比對 ----------
// 只有一邊改過就用那一邊（包含刪除）；兩邊都改過同一格，以這台為準。
const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter(k => a[k] !== undefined), kb = Object.keys(b).filter(k => b[k] !== undefined);
  return ka.length === kb.length && ka.every(k => same(a[k], b[k]));
}
// 清單：雲端那份，加上這台新增的，拿掉這台刪掉的（同樣的一組可以重複出現）
function mergeList(base, local, remote) {
  const out = [...remote], left = base.map(x => JSON.stringify(x));
  for (const x of local) { const i = left.indexOf(JSON.stringify(x)); i >= 0 ? left.splice(i, 1) : out.push(x); }
  for (const s of left) { const i = out.findIndex(x => JSON.stringify(x) === s); if (i >= 0) out.splice(i, 1); }
  return out;
}
export function merge3(base, local, remote) {
  if (same(local, base) || same(local, remote)) return remote;
  if (same(remote, base)) return local;
  if (isObj(local) && isObj(remote)) {
    const out = {}, b = isObj(base) ? base : {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) { const v = merge3(b[k], local[k], remote[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  if (Array.isArray(local) && Array.isArray(remote)) return mergeList(Array.isArray(base) ? base : [], local, remote);
  return local ?? remote; // 一邊刪、一邊改：留有改的，不丟資料
}
export function mergeDb(base, local, remote) {
  const byDate = x => ({ ...x, body: Object.fromEntries(((x && x.body) || []).map(e => [e.d, e])) }); // 身體紀錄一天一筆
  const out = merge3(byDate(base), byDate(local), byDate(remote));
  return { ...out, body: Object.values(out.body).sort((a, b) => (a.d < b.d ? -1 : 1)), liftNames: [...new Set(out.liftNames || [])] };
}
