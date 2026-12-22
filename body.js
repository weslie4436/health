// 身體頁：腰圍、體重、睡眠與兩週檢查。
import { addBody, avg, bodyStats, gap, r1, RULE } from "./core.js?v=25";
import { TARGETS as T } from "./foods.js?v=25";
import { db, save, todayIso } from "./store.js?v=25";
import { code, count, digits, esc, pages, render, sfx, toast, view } from "./ui.js?v=25";
import { nights, watchBody } from "./watch.js?v=25";

function chart(pts, goal) {
  if (pts.length < 2) return "";
  const vals = pts.map(p => p.v).concat(goal ?? []), min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const y = v => 85 - ((v - min) / (max - min)) * 80, span = gap(pts[0].d, pts[pts.length - 1].d) || 1;
  const line = pts.map(p => `${(gap(pts[0].d, p.d) / span) * 300},${y(p.v)}`).join(" ");
  return `<div class="spark"><svg viewBox="0 0 300 90" preserveAspectRatio="none">
    ${goal != null ? `<line x1="0" x2="300" y1="${y(goal)}" y2="${y(goal)}" stroke="#8ff0b4" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""}
    <polyline points="${line}" fill="none" stroke="#e4fbe9" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
    <small style="color:var(--holo-2);font-size:12px">${goal != null ? `腰圍・虛線是目標 ${goal} cm` : "體重"}</small></div>`;
}
pages.body = () => {
  const s = bodyStats(db, todayIso(), T.wake, nights()), list = [...s.asc].reverse();
  view.innerHTML = `
    <div class="datebar"><h1>身體紀錄</h1></div>
    <div class="tiles">
      <div class="tile"><div class="code">${code("WS")}</div>${s.last ? count("ws", s.last.waist, 4) : digits("--", 4)}<small>腰圍 cm・目標 ${T.waist}</small></div>
      <div class="tile"><div class="code">${code("WT")}</div>${s.wk.length ? count("wt", r1(avg(s.wk)).toFixed(1), 4) : digits("--", 4)}<small>體重 kg・近 7 天平均（${s.wk.length} 天）</small></div>
      <div class="tile"><div class="code">${code("SL")}</div>${s.beds.length ? count("sl", r1(avg(s.beds)).toFixed(1), 4) : digits("--", 4)}<small>睡眠小時・近 7 天（${s.beds.length} 晚）</small></div>
    </div>
    <form class="form" data-form="body">
      <label>體重 kg<input name="w" inputmode="decimal"></label>
      <label>腰圍 cm<input name="waist" inputmode="decimal"></label>
      <button class="primary">記錄</button>
    </form>
    ${chart(s.waists.map(e => ({ d: e.d, v: e.waist })), T.waist) || chart(s.asc.filter(e => e.w).map(e => ({ d: e.d, v: e.w })))}
    <div class="verdict">${s.verdict ? `<small>兩週檢查・${esc(s.verdict[0])}</small><b>${esc(s.verdict[1])}</b>`
      : `<small>兩週檢查</small>腰圍紀錄滿兩筆、相隔 ${RULE.days} 天以上，就會在這裡給調整建議`}</div>
    ${watchBody()}
    <h2>紀錄</h2>
    ${list.length ? `<ul class="rows">${list.map(e => `<li style="padding-left:14px"><div class="what"><b class="num">${e.w ? e.w + " kg" : "—"}</b><small>${e.d}</small></div><div class="gain num" style="width:auto">${e.waist ? "腰 " + e.waist + " cm" : ""}</div></li>`).join("")}</ul>`
      : `<p class="empty">體重每週量 3 天以上，腰圍每兩週量一次；都在早上起床、上完廁所後量</p>`}`;
};

view.addEventListener("submit", e => {
  if (e.target.dataset.form !== "body") return;
  e.preventDefault();
  const num = n => parseFloat(e.target.elements[n].value) || null, w = num("w"), waist = num("waist");
  if (!w && !waist) return sfx.no(), toast("請輸入體重或腰圍");
  db.body = addBody(db.body, todayIso(), w, waist);
  save(); render(); sfx.ok(); toast("已記錄");
});
