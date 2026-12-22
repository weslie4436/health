// 今日頁：吃了什麼、三大營養素還剩多少、照菜單吃完會到哪、重訓與有氧、昨晚上床。
import { addDays, amount, defaultQty, goalOf, modeOf, planOn, r0, r1, review, sleepH, suggest, totals, weekCount } from "./core.js?v=29";
import { FOODS, TARGETS as T } from "./foods.js?v=29";
import { byId, dayData, db, peek, save, state, todayIso } from "./store.js?v=29";
import { $, esc, num, pages, refreshView, render, sfx, toast, view } from "./ui.js?v=29";
import { setTanks } from "./tanks.js?v=29";
import { askTilt, tilt } from "./tilt.js?v=29";
import { openCamera } from "./camera.js?v=29";
import { openGoal } from "./goal.js?v=29";
import { openSearch } from "./search.js?v=29";
import { nights, watchToday } from "./watch.js?v=29";

const MENU = FOODS.filter(f => f.cat === "menu"), MACRO = [["p", "蛋白質"], ["c", "碳水"], ["f", "脂肪"]];
const goalNow = (dd = peek(), day = state.day) => goalOf(planOn(db.plans, day, T), modeOf(dd));
let plan = null, just = ""; // plan：菜單今天各再吃幾份（只有看今天才算）；just：剛點的那一列
// 還沒吃的，點一下會記多少：試算有就照試算，沒有就用平常的份數
const want = f => (plan && plan.add[f.id]) || defaultQty(f, modeOf(peek()));
const qty = (f, q) => { const [n, u] = amount(f, q); return `${n} ${u}`; };

function row(f) {
  const q = peek().items[f.id] || 0, n = q || want(f), k = v => r0((v || 0) * n), extra = q && plan ? plan.add[f.id] : 0;
  const skip = !q && plan && f.cat === "menu" && !plan.add[f.id], [a, u] = amount(f, q);
  return `<li class="${q ? "done" : ""}${skip ? " skip" : ""}${just === f.id ? " just" : ""}" data-id="${f.id}">
    <button class="tick" data-act="toggle" aria-pressed="${!!q}" aria-label="${esc(f.name)} ${esc(qty(f, n))}"></button>
    <div class="what"><b>${esc(f.name)}</b>${f.src === "est" ? `<span class="est">估</span>` : ""}</div>
    ${q ? `<div class="step"><button data-act="dec" aria-label="減少">−</button><span>${num("q" + f.id, a)} ${esc(u)}</span><button data-act="inc" aria-label="增加">＋</button></div>`
      : `<div class="want">${esc(qty(f, n))}</div>`}
    <small class="sub">${num("k" + f.id, k(f.kcal))} 大卡${extra ? `<em>再 ${esc(qty(f, extra))}</em>` : skip ? "・今天可略過" : ""}</small>
    ${f.caf && !f.p ? `<div class="pcf">咖啡因 ${k(f.caf)} mg</div>` : `<div class="pcf">${MACRO.map(([m, t]) => `<span class="${m}"><span class="sr">${t}</span>${num(m + f.id, k(f[m]))}</span>`).join("")}</div>`}</li>`;
}
const cols = `<span class="cols" aria-hidden="true"><i>蛋白</i><i>碳水</i><i>脂肪</i></span>`;

// 水槽下面那句話：照菜單吃完會怎樣
function outlook(t, g) {
  if (!plan) return "";
  const e = plan.end, short = r0(g.p - e.p), fat = r0(e.f - g.f), over = r0(t.kcal - g.kcal);
  const issue = [short >= 5 && `蛋白質還差 ${short} g`, fat >= 3 && `脂肪超過 ${fat} g`].filter(Boolean).join("、");
  if (!Object.keys(plan.add).length) return over > 0 ? `今天已超過上限 ${over} 大卡` : `今天吃到這裡就好${issue ? `，${issue}` : ""}`;
  return `淡色水位是照下面份量吃完：${r0(e.kcal)} 大卡，${issue || "三項都在目標內"}`;
}
// 達標、還差、超過：蛋白質是要吃到，碳水與脂肪是不要超過
function state3(k, v, goal) {
  const d = r0(goal) - r0(v);
  if (k === "p") return d <= 0 ? "已達標" : `還差 ${num("d" + k, d)} g`;
  return d < 0 ? `<span class="over">超過 ${num("d" + k, -d)} g</span>` : `還能吃 ${num("d" + k, d)} g`;
}
const mini = $("#mini");
// 捲到看不見總計時，頂端留一條精簡版
const peekMini = () => { const sum = view.querySelector(".sum"); mini.classList.toggle("show", !!sum && sum.getBoundingClientRect().bottom < 70); };
addEventListener("scroll", peekMini, { passive: true });

pages.today = () => {
  const { day, tidy } = state, now = day === todayIso();
  const dd = peek(), items = dd.items, t = totals(dd, byId), d = new Date(day + "T00:00"), m = modeOf(dd), g = goalNow();
  plan = now ? suggest(MENU, items, t, g, m) : null;
  const wk = "日一二三四五六"[d.getDay()], left = r0(g.kcal) - r0(t.kcal);
  // 自己拍過／建過的東西，照記過的天數排，常吃的在上面
  const used = id => Object.values(db.days).filter(x => x.items && x.items[id]).length;
  const mine = Object.values(db.custom).filter(f => f.own && !f.hidden).sort((a, b) => used(b.id) - used(a.id) || (b.id > a.id ? 1 : -1))
    .filter((f, i) => i < 12 || items[f.id]);
  const shown = new Set(mine.map(f => f.id));
  const extra = Object.keys(items).filter(id => byId[id] && !shown.has(id) && (byId[id].cat === "db" || byId[id].cat === "out"));
  const act = dd.act || {}, check = now ? review(db, day, T, byId) : null;
  const bed = peek(addDays(day, -1)).bed || "", sh = sleepH(bed, T.wake), night = nights()[day];
  const cap = (name, v, max, unit) => `<span class="${v > max ? "over" : ""}">${name} ${num("s" + name, r0(v))}／${max} ${unit}</span>`;
  view.innerHTML = `
    <div class="datebar">
      <button data-act="prev" aria-label="前一天">‹</button>
      <h1>${num("date", String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0"), "n-date")}<small>週${wk}${now ? "・今天" : ""}</small></h1>
      <button data-act="next" aria-label="後一天">›</button>
    </div>
    ${check && check.next ? `<button class="advice" data-act="advice"><small>兩週檢查・${esc(check.say)}</small><b>${esc(check.act)}</b><span>看看</span></button>` : ""}
    <section class="sum" aria-label="今日總計">
      <div class="big">
        <div class="kc"><div class="rel">${num("kcal", r0(t.kcal), "n-xl from0 float")}</div><small>大卡・上限 ${g.kcal}（${m === "train" ? "重訓日" : "休息日"}）</small></div>
        <div class="lf"><small>${left < 0 ? "超過" : "還能吃"}</small><div>${num("left", Math.abs(left), "n-l from0")}</div><small>大卡</small></div>
      </div>
      <div class="tanks"${tilt.state === "ask" || tilt.state === "no" ? ' data-act="tilt"' : ""}>${MACRO.map(([k, n]) => `<div class="tank" aria-label="${n}"><div class="rel">${num(k, r0(t[k]), "n-m from0 float")}</div><small>／${g[k]} g</small></div>`).join("")}</div>
      <div class="under">${MACRO.map(([k, n]) => `<span><b>${n}</b>${state3(k, t[k], g[k])}</span>`).join("")}</div>
      ${tilt.state === "ask" ? `<button class="tip" data-act="tilt">點一下水槽，水會跟著手機晃動</button>` : ""}
      ${plan ? `<p class="note">${outlook(t, g)}</p>` : ""}
      <div class="caps">${cap("鈉", t.na, T.na, "mg")}${cap("咖啡因", t.caf, T.caf, "mg")}<button data-act="goal">調整比例</button></div>
    </section>
    ${watchToday(day)}
    <div class="chips">
      ${[["lift", "重訓"], ["cardio", "有氧"]].map(([k, n]) =>
        `<button class="chip act ${act[k] ? "on" : ""}" data-act="${k}" aria-pressed="${!!act[k]}"><i></i>${n}<small>${act[k] ? "已做" : "未做"}</small></button>`).join("")}
      ${night ? `<span class="chip night">昨晚 ${night.from}–${night.to}<span class="tn">睡 ${r1(night.h)} 小時${night.score ? `・${night.score} 分` : ""}</span></span>`
        : `<label class="chip ${bed ? "set" : ""}">昨晚上床<input type="time" data-bed value="${bed}">${sh ? `<span class="tn">睡 ${r1(sh)} 小時</span>` : ""}</label>`}
    </div>
    <h2>固定菜單${cols}</h2>
    <ul class="rows food">${MENU.map(row).join("")}</ul>
    <h2>飲料</h2>
    <ul class="rows food">${FOODS.filter(f => f.cat === "drink").map(row).join("")}</ul>
    ${mine.length ? `<h2>我的常吃<button class="tidy" data-act="tidy">${tidy ? "完成" : "整理"}</button>${tidy ? "" : cols}</h2><ul class="rows${tidy ? "" : " food"}">${mine.map(f => tidy
      ? `<li data-id="${f.id}"><div class="what"><b>${esc(f.name)}</b></div><button class="tidy" data-act="drop">移除</button></li>` : row(f)).join("")}</ul>` : ""}
    ${extra.length ? `<h2>其他${cols}</h2><ul class="rows food">${extra.map(id => row(byId[id])).join("")}</ul>` : ""}
    <h2>外食與其他</h2>
    <div class="adds">
      <button data-act="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>搜尋<small>外食與資料庫</small></button>
      <button data-act="cam"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>拍一下<small>條碼、標示、餐點</small></button>
    </div>`;
  just = "";
  mini.innerHTML = `<span><small>${left < 0 ? "超過" : "還能吃"}</small>${num("mleft", Math.abs(left))}</span>` + MACRO.map(([k, n]) => `<span class="${k}" style="--k:${Math.min(1, t[k] / Math.max(1, g[k]))}"><small>${n}</small>${num("m" + k, r0(t[k]))}<i>／${g[k]}</i></span>`).join("");
  setTanks(view.querySelector(".tanks"), MACRO.map(([k]) => ({ now: t[k], goal: g[k], end: plan && plan.end[k] })));
  peekMini();
};

view.addEventListener("click", e => {
  // 還沒吃的那一列，點哪裡都算；吃過的只認勾選與加減，免得誤觸取消
  const li = e.target.closest("li"), b = e.target.closest("[data-act]") || (li && li.matches(".food li:not(.done)") ? li.querySelector(".tick") : null); if (!b) return;
  const id = li && li.dataset.id, act = b.dataset.act;
  if (act === "prev" || act === "next") { state.day = addDays(state.day, act === "prev" ? -1 : 1); return render(act); }
  if (act === "goal") return openGoal();
  if (act === "tilt") return askTilt().then(s => { if (s === "on") sfx.ok(); if (s === "no") toast("沒有動作權限，把 App 關掉重開再點一次"); render(); });
  if (act === "advice") { const c = review(db, todayIso(), T, byId); return openGoal(c.next, c.say); }
  if (act === "search") return openSearch();
  if (act === "cam") return openCamera();
  if (act === "tidy") { state.tidy = !state.tidy; return render(); }
  if (act === "drop") { db.custom[id].hidden = true; save(); return render(); } // 只從常吃清單藏起來，過去的紀錄照算
  const dd = dayData(), items = dd.items;
  if (act === "lift" || act === "cardio") {
    const before = goalNow(dd).kcal;
    (dd.act ||= {})[act] = !dd.act[act];
    const on = dd.act[act], after = goalNow(dd).kcal, name = act === "lift" ? "重訓" : "有氧";
    on ? sfx.ok() : sfx.drain();
    toast(`${on ? "已記" : "已取消"}${name}・本週 ${weekCount(db.days, act, state.day)} 次${after !== before ? `・上限改 ${after}` : ""}`);
  }
  if (act === "toggle") items[id] ? delete items[id] : (items[id] = want(byId[id]), just = id);
  const step = byId[id] && byId[id].per100 ? 0.5 : 1;
  if (act === "inc") items[id] = +((items[id] || 0) + step).toFixed(2);
  if (act === "dec") (items[id] || 0) - step > 0.001 ? items[id] = +(items[id] - step).toFixed(2) : delete items[id];
  const reached = totals(dd, byId).p >= goalNow(dd).p; // 蛋白質第一次達標時響一次
  if (reached && !dd.hit) sfx.full();
  reached ? (dd.hit = true) : delete dd.hit;
  save(); render();
});
view.addEventListener("change", e => {
  if (!e.target.matches("[data-bed]")) return;
  const prev = dayData(addDays(state.day, -1));
  e.target.value ? (prev.bed = e.target.value) : delete prev.bed;
  save(); render();
});
// 這次開著的期間已經同意過（或這台不用問）就直接啟用；還沒的話才出現提示
askTilt().then(s => s !== "on" && state.tab === "today" && refreshView());
