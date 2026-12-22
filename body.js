// 身體頁：腰圍、體重、睡眠與兩週檢查。
import { addBody, avg, bodyStats, gap, r1, review, RULE } from "./core.js?v=29";
import { TARGETS as T } from "./foods.js?v=29";
import { byId, db, save, todayIso } from "./store.js?v=29";
import { esc, num, pages, render, sfx, toast, view } from "./ui.js?v=29";
import { nights, watchBody } from "./watch.js?v=29";

function chart(pts, goal) {
  if (pts.length < 2) return "";
  const vals = pts.map(p => p.v).concat(goal ?? []), min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const y = v => 85 - ((v - min) / (max - min)) * 80, span = gap(pts[0].d, pts[pts.length - 1].d) || 1;
  const line = pts.map(p => `${(gap(pts[0].d, p.d) / span) * 300},${y(p.v)}`).join(" ");
  return `<div class="spark"><svg viewBox="0 0 300 90" preserveAspectRatio="none">
    ${goal != null ? `<line x1="0" x2="300" y1="${y(goal)}" y2="${y(goal)}" stroke="#7fe3bd" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""}
    <polyline points="${line}" fill="none" stroke="#e9fbf4" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
    <small>${goal != null ? `腰圍・虛線是目標 ${goal} cm` : "體重"}</small></div>`;
}
pages.body = () => {
  const s = bodyStats(db, todayIso(), T.wake, nights()), v = review(db, todayIso(), T, byId), list = [...s.asc].reverse();
  view.innerHTML = `
    <div class="datebar"><h1>身體紀錄</h1></div>
    <div class="tiles three">
      <div class="tile"><span>腰圍</span>${s.last ? num("ws", s.last.waist, "n-m from0") : `<b class="n-m">–</b>`}<small>cm・目標 ${T.waist}</small></div>
      <div class="tile"><span>體重</span>${s.wk.length ? num("wt", r1(avg(s.wk)).toFixed(1), "n-m from0") : `<b class="n-m">–</b>`}<small>kg・7 天平均</small></div>
      <div class="tile"><span>睡眠</span>${s.beds.length ? num("sl", r1(avg(s.beds)).toFixed(1), "n-m from0") : `<b class="n-m">–</b>`}<small>小時・7 天平均</small></div>
    </div>
    <form class="form" data-form="body">
      <label>體重 kg<input name="w" inputmode="decimal"></label>
      <label>腰圍 cm<input name="waist" inputmode="decimal"></label>
      <button class="primary">記錄</button>
    </form>
    ${chart(s.waists.map(e => ({ d: e.d, v: e.waist })), T.waist) || chart(s.asc.filter(e => e.w).map(e => ({ d: e.d, v: e.w })))}
    <div class="verdict"><small>兩週檢查${v ? "・" + esc(v.say) : ""}</small>${v ? `<b>${esc(v.act)}</b>${v.next ? `<button class="primary" data-act="advice">看建議的目標</button>` : ""}`
      : `腰圍量滿兩次（隔 ${RULE.days} 天以上），或體重連續記兩週，就會在這裡建議要不要調整目標`}</div>
    ${watchBody()}
    <h2>紀錄</h2>
    ${list.length ? `<ul class="rows">${list.map(e => `<li><div class="what"><b>${e.w ? e.w + " kg" : "—"}</b><small>${e.d}</small></div><div class="gain">${e.waist ? "腰 " + e.waist + " cm" : ""}</div></li>`).join("")}</ul>`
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
