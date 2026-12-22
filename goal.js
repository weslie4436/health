// 每日目標：熱量上限、三大營養素比例。拖比例條或按加減，下面直接看到要吃什麼；從今天起生效，過去不變。
import { amount, goalOf, modeOf, planOn, r0, same, suggest } from "./core.js?v=29";
import { FOODS, TARGETS as T } from "./foods.js?v=29";
import { db, peek, save, todayIso } from "./store.js?v=29";
import { $, esc, jumpNum, num, render, setNum, sfx, toast } from "./ui.js?v=29";

const sheet = $("#goal"), body = $("#goal-body"), MENU = FOODS.filter(f => f.cat === "menu"), NONE = { kcal: 0, p: 0, c: 0, f: 0 };
const LIM = { p: [80, 250], f: [30, 130], kcal: [1500, 4000], c: 50 }; // 碳水至少留 50 g，比例條才拖得動
let d = null, mode = "rest";
const clone = p => ({ p: p.p, f: p.f, kcal: { ...p.kcal } });
const base = () => ({ p: T.p, f: T.f, kcal: { ...T.kcal } });
const share = g => { const s = g.p * 4 + g.c * 4 + g.f * 9; return [(g.p * 4) / s, (g.c * 4) / s, (g.f * 9) / s]; };
const fits = x => Math.min(x.kcal.train, x.kcal.rest) - x.p * 4 - x.f * 9 >= LIM.c * 4;

export function openGoal(next, why) {
  const old = planOn(db.plans, todayIso(), T);
  d = clone(next || old); mode = modeOf(peek(todayIso())); sheet.hidden = false;
  const line = (k, name, note) => `<div class="gl ${k}"><span>${name}<small>${note}</small></span>${k === "c" ? "" : `<button data-g="${k}-" aria-label="${name}減少">−</button>`}<b>${num("g" + k, "")} ${k === "kcal" ? "大卡" : "g"}</b>${k === "c" ? "" : `<button data-g="${k}+" aria-label="${name}增加">＋</button>`}</div>`;
  body.innerHTML = `${why ? `<p class="why">${esc(why)}。建議的數字已經填好，可以再改</p>` : ""}
    <div class="spans two" role="group" aria-label="哪一種日子"><button data-g="rest">休息日</button><button data-g="train">重訓日</button></div>
    ${line("kcal", "熱量上限", "兩種日子分開設")}
    <div class="ratio">${[["p", "蛋白質"], ["c", "碳水"], ["f", "脂肪"]].map(([k, n]) => `<span class="${k}"><b></b><small>${n}</small></span>`).join("")}
      <i role="slider" tabindex="0" data-h="p" aria-label="蛋白質比例"></i><i role="slider" tabindex="0" data-h="f" aria-label="脂肪比例"></i></div>
    ${line("p", "蛋白質", "")}${line("c", "碳水", "剩下的熱量")}${line("f", "脂肪", "")}
    <p class="warn" hidden></p>
    <div class="eat"><small></small><p></p></div>
    <div class="foot"><button class="ghost" data-g="reset">恢復預設</button><button class="primary" data-g="save">套用，從今天開始</button></div>`;
  paint(true);
}
function paint(quick) {
  const g = goalOf(d, mode), s = share(g), pp = r0(s[0] * 100), fp = r0(s[2] * 100), pct = [pp, 100 - pp - fp, fp], put = quick ? jumpNum : setNum, q = x => body.querySelector(x);
  for (const k of ["kcal", "p", "c", "f"]) put(q(`[data-num="g${k}"]`), g[k]);
  body.querySelectorAll(".spans button").forEach(b => { b.classList.toggle("on", b.dataset.g === mode); b.setAttribute("aria-pressed", b.dataset.g === mode); });
  body.querySelectorAll(".ratio > span").forEach((el, i) => { el.style.width = s[i] * 100 + "%"; el.querySelector("b").textContent = pct[i] + "%"; });
  const hp = q('[data-h="p"]'), hf = q('[data-h="f"]'); hp.style.left = s[0] * 100 + "%"; hf.style.left = (s[0] + s[1]) * 100 + "%";
  hp.setAttribute("aria-valuenow", d.p); hp.setAttribute("aria-valuetext", d.p + " 克"); hf.setAttribute("aria-valuenow", d.f); hf.setAttribute("aria-valuetext", d.f + " 克");
  const low = (d.f * 9) / d.kcal[mode], warn = q(".warn"); warn.hidden = low >= T.fatLow;
  warn.textContent = `脂肪只佔熱量 ${r0(low * 100)}%。文獻建議 15–30%，長期不要更低`;
  const { add, end } = suggest(MENU, {}, NONE, g, mode), list = MENU.filter(f => add[f.id]).map(f => `${f.name} ${amount(f, add[f.id]).join(" ")}`);
  q(".eat small").textContent = `照這個比例，一天的菜單・${r0(end.kcal)} 大卡`;
  q(".eat p").textContent = list.join("、");
}
// 改一項；超出範圍或碳水不夠就停在原地
function set(k, v, quick) {
  const next = clone(d); v = Math.max(LIM[k][0], Math.min(LIM[k][1], v));
  if (k === "kcal") next.kcal[mode] = v; else next[k] = v;
  if (!fits(next) || same(next, d)) return false;
  d = next; paint(quick); return true;
}
body.addEventListener("click", e => {
  const b = e.target.closest("[data-g]"); if (!b) return;
  const a = b.dataset.g;
  if (a === "rest" || a === "train") { mode = a; sfx.tab(); return paint(); }
  if (a === "reset") { d = base(); sfx.tab(); return paint(); }
  if (a === "save") {
    const t = todayIso(), before = { ...db.plans }; delete before[t];
    if (same(planOn(before, t, T), d)) delete db.plans[t]; else db.plans[t] = clone(d);
    save(); sheet.hidden = true; render(); sfx.ok(); return toast("已套用，從今天開始");
  }
  const k = a.slice(0, -1), dir = a.endsWith("+") ? 1 : -1, step = k === "kcal" ? 50 : 5, now = k === "kcal" ? d.kcal[mode] : d[k];
  set(k, dir > 0 ? Math.floor(now / step) * step + step : Math.ceil(now / step) * step - step) ? sfx.tab() : sfx.no();
});
// 拖比例條：左邊那顆管蛋白質、右邊那顆管脂肪，碳水吸收差額
let held = null;
const drag = e => {
  const r = body.querySelector(".ratio").getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), k = d.kcal[mode];
  const v = held === "p" ? (x * k) / 4 : ((1 - x) * k) / 9;
  if (set(held, Math.round(v / 5) * 5, true)) sfx.tick();
};
body.addEventListener("pointerdown", e => {
  const bar = e.target.closest(".ratio"); if (!bar) return;
  const r = bar.getBoundingClientRect(), s = share(goalOf(d, mode)), x = (e.clientX - r.left) / r.width;
  held = Math.abs(x - s[0]) <= Math.abs(x - s[0] - s[1]) ? "p" : "f"; bar.setPointerCapture(e.pointerId); bar.classList.add("held"); drag(e);
});
body.addEventListener("pointermove", e => held && drag(e));
for (const n of ["pointerup", "pointercancel"]) body.addEventListener(n, () => { held = null; const b = body.querySelector(".ratio"); b && b.classList.remove("held"); });
body.addEventListener("keydown", e => {
  const h = e.target.dataset.h, dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!h || !dir) return;
  e.preventDefault(); set(h, d[h] + 5 * (h === "f" && e.key.match(/Left|Right/) ? -dir : dir), true);
});
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.id === "goal-close") sheet.hidden = true; });
