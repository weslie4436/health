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

// ---------- 每日目標 ----------
// plans：{ 開始日: { p, f, kcal: { train, rest } } }。改目標只影響那天以後，過去的日子照當時的算。
export function planOn(plans, day, T) {
  const d = Object.keys(plans || {}).filter(x => x <= day).sort().pop();
  return d ? plans[d] : { p: T.p, f: T.f, kcal: T.kcal };
}
// 碳水＝熱量扣掉蛋白質（每克 4 大卡）與脂肪（每克 9 大卡）後剩下的
export const goalOf = (plan, mode) => ({ kcal: plan.kcal[mode], p: plan.p, c: Math.max(0, r0((plan.kcal[mode] - plan.p * 4 - plan.f * 9) / 4)), f: plan.f });
// 份數 → 實際的量：「100 g」吃 2 份是 200 g，「顆」吃 6 份是 6 顆
export function amount(f, q) {
  if (f.per100) return [r0(q * 100), "g"];
  const unit = (f.unit || "份").replace(/[（(].*?[）)]/g, "").trim(), m = /^約?\s*([\d.]+|一|半)\s*(.+)$/.exec(unit); // 「一份」「約 450 g」「半顆」
  return m ? [r1(({ 一: 1, 半: 0.5 }[m[1]] || +m[1]) * q), m[2]] : [r1(q), unit];
}

// 固定菜單今天各再吃幾份，最接近目標又不超過熱量上限。把每種份數組合都試過，挑扣分最少的。
// 扣分：蛋白質不足、脂肪超過最重，其次是離平常的份數太遠，最後才是熱量沒用完。
const COST = { short: 1, fat: 1, spare: 0.02, change: 3, more: 3 };
export function suggest(menu, items, t, goal, mode) {
  const list = menu.map(f => {
    const q = items[f.id] || 0, def = defaultQty(f, mode), top = Math.max(0, Math.floor((f.max || def) - q));
    return { f, max: top, cost: n => (q ? n * COST.more : (Math.abs(n - def) / def) * COST.change) };
  });
  let best = { cost: Infinity };
  (function walk(i, e, cost, add) {
    if (cost >= best.cost) return;
    if (i === list.length) {
      const all = cost + Math.max(0, goal.p - e.p) * COST.short + Math.max(0, e.f - goal.f) * COST.fat + Math.max(0, goal.kcal - e.kcal) * COST.spare;
      if (all < best.cost) best = { cost: all, add: { ...add }, end: e };
      return;
    }
    const { f, max, cost: c } = list[i];
    for (let n = 0; n <= max; n++) {
      const kcal = e.kcal + f.kcal * n;
      if (n && kcal > goal.kcal) break;
      walk(i + 1, { kcal, p: e.p + f.p * n, c: e.c + f.c * n, f: e.f + f.f * n }, cost + c(n), n ? { ...add, [f.id]: n } : add);
    }
  })(0, { kcal: t.kcal, p: t.p, c: t.c, f: t.f }, 0, {});
  return { add: best.add, end: best.end };
}

// ---------- 身體與兩週檢查 ----------
// 腰圍變化（cm）、體重每週掉太快／算有在掉（kg）、兩筆腰圍至少隔幾天、調整後幾天內不再動、一次減多少大卡、超過上限多少先不降
export const RULE = { waist: 0.5, fast: 1, slow: 0.2, days: 10, hold: 14, cut: 150, big: 250, over: 100 };
// nights：手錶量到的睡眠 { 起床日: { h } }，有就用，沒有才用手填的上床時間推算
export function bodyStats(db, today, wake, nights = {}) {
  const asc = [...db.body].sort((a, b) => (a.d < b.d ? -1 : 1));
  const wIn = (from, to) => asc.filter(e => e.w && gap(e.d, today) >= from && gap(e.d, today) <= to).map(e => e.w);
  const waists = asc.filter(e => e.waist);
  const beds = Array.from({ length: 7 }, (_, i) => (nights[addDays(today, -i)] || {}).h || sleepH((db.days[addDays(today, -1 - i)] || {}).bed, wake)).filter(Boolean);
  return { asc, wk: wIn(0, 6), wIn, waists, last: waists[waists.length - 1], beds };
}
// 近 14 天（不含今天）記得夠完整的日子，平均比當天上限多幾大卡；不到 5 天就不下結論
export function intake(db, today, T, byId) {
  const over = [];
  for (let n = 1; n <= 14; n++) {
    const d = addDays(today, -n), dd = db.days[d], k = totals(dd, byId).kcal;
    if (k >= 1000) over.push(k - planOn(db.plans, d, T).kcal[modeOf(dd)]);
  }
  return over.length >= 5 ? avg(over) : null;
}
// 減熱量：先減脂肪，脂肪到下限後才由碳水（剩下的熱量）吸收
export function cutPlan(plan, n, T) {
  n = Math.min(n, plan.kcal.rest - T.kcalMin);
  if (n < 50) return null;
  const rest = plan.kcal.rest - n, room = Math.floor((plan.f - (rest * T.fatFloor) / 9) / 5) * 5;
  return { p: plan.p, f: plan.f - Math.max(0, Math.min(n >= RULE.big ? 15 : 10, room)), kcal: { train: plan.kcal.train - n, rest } };
}
const md = d => +d.slice(5, 7) + "/" + +d.slice(8);
export function planDiff(a, b) {
  const out = [], k = b.kcal.rest - a.kcal.rest, c = goalOf(b, "rest").c - goalOf(a, "rest").c;
  if (k) out.push(`熱量上限 ${k > 0 ? "+" : "−"}${Math.abs(k)} 大卡`);
  if (b.f !== a.f) out.push(`脂肪 ${a.f} → ${b.f} g`);
  if (Math.abs(c) >= 5) out.push(`碳水 ${c > 0 ? "+" : "−"}${Math.abs(c)} g`);
  return out.join("、");
}
// 看腰圍（優先）與體重有沒有在動，該調就給出新的目標。回傳 { say 發生什麼事, act 怎麼做, next 新目標或 null }；資料不夠回 null
export function review(db, today, T, byId) {
  const s = bodyStats(db, today, T.wake), plan = planOn(db.plans, today, T);
  let since = null, was = T.kcal;
  for (const d of Object.keys(db.plans || {}).filter(x => x <= today).sort()) { if (!same(db.plans[d].kcal, was)) since = d; was = db.plans[d].kcal; }
  if (since && gap(since, today) < RULE.hold) return { say: `${md(since)} 調整過熱量`, act: `滿兩週（${md(addDays(since, RULE.hold))}）再檢查，先照做`, next: null };
  const far = s.wIn(14, 20), weeks = far.length > 1 ? 2 : 1, old = far.length > 1 ? far : s.wIn(7, 13);
  const loss = s.wk.length > 1 && old.length > 1 ? (avg(old) - avg(s.wk)) / weeks : null; // 每週掉幾公斤
  const last = s.last && gap(s.last.d, today) <= RULE.hold ? s.last : null, ref = last && [...s.waists].reverse().find(e => gap(e.d, last.d) >= RULE.days);
  if (!ref && loss == null) return null;
  const dW = ref ? last.waist - ref.waist : null;
  const size = r1(Math.abs(ref ? dW : loss)), down = ref ? dW < 0 : loss > 0;
  const say = ref ? `腰圍 ${gap(ref.d, last.d)} 天${size ? `${down ? "少" : "多"} ${size} cm` : "沒變"}` : size ? `體重每週${down ? "少" : "多"} ${size} kg` : "體重沒變";
  if (loss > RULE.fast) { const next = { ...plan, kcal: { train: plan.kcal.train + RULE.cut, rest: plan.kcal.rest + RULE.cut } }; return { say: `${say}，體重掉太快`, act: planDiff(plan, next), next }; }
  const dir = ref ? (dW <= -RULE.waist ? -1 : dW < RULE.waist ? 0 : 1) : loss >= RULE.slow ? -1 : loss > -RULE.slow ? 0 : 1;
  if (dir < 0) return { say, act: "有在瘦，照做不用改", next: null };
  const over = intake(db, today, T, byId);
  if (over > RULE.over) return { say: `${say}，近兩週平均每天超過上限 ${r0(over)} 大卡`, act: "先吃到上限內，目標不用降", next: null };
  const next = cutPlan(plan, dir ? RULE.big : RULE.cut, T);
  return { say, act: next ? planDiff(plan, next) : "熱量已經到下限，改成每週多一次有氧", next };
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
