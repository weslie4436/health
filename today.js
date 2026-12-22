// 今日頁：吃了什麼、還剩多少、重訓與有氧、昨晚上床。
import { addDays, defaultQty, modeOf, r0, r1, sleepH, totals, weekCount } from "./core.js?v=26";
import { FOODS, TARGETS as T } from "./foods.js?v=26";
import { byId, dayData, db, peek, save, state, todayIso } from "./store.js?v=26";
import { bar, count, digits, esc, pages, pips, render, sfx, toast, view } from "./ui.js?v=26";
import { openCamera } from "./camera.js?v=26";
import { openSearch } from "./search.js?v=26";
import { nights, watchToday } from "./watch.js?v=26";

const defOf = f => defaultQty(f, modeOf(peek()));

// ---------- 今日 ----------
function row(f) {
  const q = peek().items[f.id] || 0;
  const tag = f.src === "est" ? `<span class="est">估</span>` : "";
  const sub = f.caf && !f.p ? `${f.unit}・咖啡因 ${f.caf} mg` : `${f.per100 ? "每 100 g" : f.unit}・${r0(f.kcal)} 大卡`;
  const qty = f.per100 ? `${r0(q * 100)} g` : q;
  const gain = f.caf && !f.p ? `${r0(f.caf * (q || 1))} mg` : `${r0(f.p * (q || defOf(f)))} g`;
  return `<li class="${q ? "done" : ""}" data-id="${f.id}">
    <button class="tick" data-act="toggle" aria-label="${esc(f.name)}"></button>
    <div class="what"><b>${esc(f.name)}</b>${tag}<small>${esc(sub)}</small></div>
    ${q ? `<div class="step"><button data-act="dec" aria-label="減少">−</button><span class="num">${!f.per100 && Number.isInteger(q) && q <= 8 ? pips(q, Math.max(q, defOf(f))) : qty}</span><button data-act="inc" aria-label="增加">＋</button></div>` : ""}
    <div class="gain num">${gain}</div></li>`;
}
pages.today = () => {
  const { day, tidy } = state;
  const t = totals(peek(), byId), d = new Date(day + "T00:00");
  const wk = "日一二三四五六"[d.getDay()];
  const items = peek().items;
  // 自己拍過／建過的東西，照記過的天數排，常吃的在上面
  const used = id => Object.values(db.days).filter(x => x.items && x.items[id]).length;
  const mine = Object.values(db.custom).filter(f => f.own && !f.hidden).sort((a, b) => used(b.id) - used(a.id) || (b.id > a.id ? 1 : -1))
    .filter((f, i) => i < 12 || items[f.id]);
  const shown = new Set(mine.map(f => f.id));
  const extra = Object.keys(items).filter(id => byId[id] && !shown.has(id) && (byId[id].cat === "db" || byId[id].cat === "out"));
  const act = peek().act || {}, m = modeOf(peek()), kmax = T.kcal[m];
  const bed = peek(addDays(day, -1)).bed || "", sh = sleepH(bed, T.wake), night = nights()[day];
  const warn = (v, max) => (v > max ? "over-text" : "");
  view.innerHTML = `
    <div class="datebar">
      <button data-act="prev" aria-label="前一天">‹</button>
      <h1>${digits(String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0"), 2.4)}<span class="sr">${d.getMonth() + 1} 月 ${d.getDate()} 日</span><small>週${wk}${day === todayIso() ? "・今天" : ""}</small></h1>
      <button data-act="next" aria-label="後一天">›</button>
    </div>
    <section class="sum">
      <div class="big">
        <div class="pr">${count("p", r0(t.p), 6)}<small>/ ${T.p} g 蛋白質</small></div>
        <div class="kc">${count("kcal", r0(t.kcal), 5)}<small>/ ${kmax} 大卡上限<br>${t.kcal > kmax ? `超過 ${r0(t.kcal - kmax)}` : `還能吃 ${r0(kmax - t.kcal)}`}</small></div>
      </div>
      <div class="bars">
        ${bar("PR", t.p, T.p, 5, 3)}
        ${bar("KC", t.kcal, kmax, 100, 2, true)}
        ${bar("NA", t.na, T.na, 125, 1, true)}
        ${bar("CF", t.caf, T.caf, 25, 1, true)}
      </div>
    </section>
    ${watchToday(day)}
    <div class="chips">
      ${[["lift", "重訓"], ["cardio", "有氧"]].map(([k, n]) =>
        `<button class="chip act ${act[k] ? "on" : ""}" data-act="${k}" aria-pressed="${!!act[k]}"><i></i>${n}<small>${act[k] ? "已做" : "未做"}</small></button>`).join("")}
      ${night ? `<span class="chip on night">昨晚 ${night.from}–${night.to}<span class="num">睡 ${r1(night.h)} 小時${night.score ? `・${night.score} 分` : ""}</span></span>`
        : `<label class="chip ${bed ? "on" : ""}">昨晚上床<input type="time" data-bed value="${bed}">${sh ? `<span class="num">睡 ${r1(sh)} 小時</span>` : ""}</label>`}
    </div>
    <h2>01 固定菜單</h2>
    <ul class="rows">${FOODS.filter(f => f.cat === "menu").map(row).join("")}</ul>
    <h2>02 飲料</h2>
    <ul class="rows">${FOODS.filter(f => f.cat === "drink").map(row).join("")}</ul>
    ${mine.length ? `<h2>03 我的常吃<button class="tidy" data-act="tidy">${tidy ? "完成" : "整理"}</button></h2><ul class="rows">${mine.map(f => tidy
      ? `<li data-id="${f.id}" style="padding-left:14px"><div class="what"><b>${esc(f.name)}</b></div><button class="tidy" data-act="drop">移除</button></li>` : row(f)).join("")}</ul>` : ""}
    ${extra.length ? `<h2>其他</h2><ul class="rows">${extra.map(id => row(byId[id])).join("")}</ul>` : ""}
    <h2>04 外食與其他</h2>
    <div class="adds">
      <button data-act="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>搜尋<small>外食與資料庫</small></button>
      <button data-act="cam"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>拍一下<small>條碼、標示、餐點</small></button>
    </div>`;
};

view.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const li = b.closest("li"), id = li && li.dataset.id, act = b.dataset.act;
  if (act === "prev" || act === "next") { state.day = addDays(state.day, act === "prev" ? -1 : 1); return render(); }
  if (act === "search") return openSearch();
  if (act === "cam") return openCamera();
  if (act === "tidy") { state.tidy = !state.tidy; return render(); }
  if (act === "drop") { db.custom[id].hidden = true; save(); return render(); } // 只從常吃清單藏起來，過去的紀錄照算
  const dd = dayData(), items = dd.items;
  if (act === "lift" || act === "cardio") {
    const before = T.kcal[modeOf(dd)];
    (dd.act ||= {})[act] = !dd.act[act];
    const on = dd.act[act], after = T.kcal[modeOf(dd)], name = act === "lift" ? "重訓" : "有氧";
    on ? sfx.ok() : sfx.drain();
    toast(`${on ? "已記" : "已取消"}${name}・本週 ${weekCount(db.days, act, state.day)} 次${after !== before ? `・上限改 ${after}` : ""}`);
  }
  if (act === "toggle") items[id] ? delete items[id] : (items[id] = defOf(byId[id]));
  const step = byId[id] && byId[id].per100 ? 0.5 : 1;
  if (act === "inc") items[id] = +((items[id] || 0) + step).toFixed(2);
  if (act === "dec") (items[id] || 0) - step > 0.001 ? items[id] = +(items[id] - step).toFixed(2) : delete items[id];
  const reached = totals(dd, byId).p >= T.p; // 蛋白質第一次達標時響一次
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
