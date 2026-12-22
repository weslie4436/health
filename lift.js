// 訓練頁：本週次數、每個動作的重量與次數。
import { trend, weekCount } from "./core.js?v=26";
import { LIFTS, TARGETS as T } from "./foods.js?v=26";
import { dayData, db, save, todayIso } from "./store.js?v=26";
import { code, count, esc, pages, pips, render, sfx, toast, view } from "./ui.js?v=26";
import { watchActs } from "./watch.js?v=26";

pages.lift = () => {
  const t = todayIso(), week = k => weekCount(db.days, k, t);
  const names = LIFTS.concat(db.liftNames);
  view.innerHTML = `<div class="datebar"><h1>訓練紀錄</h1></div>
    <div class="tiles">
      <div class="tile"><div class="code">${code("LF")}</div>${pips(week("lift"), T.liftDays)}<small>本週重訓 ${week("lift")} / ${T.liftDays}</small></div>
      <div class="tile"><div class="code">${code("CD")}</div>${count("cd", week("cardio"), 4)}<small>本週有氧次數</small></div>
    </div>` + names.map(name => {
    const sets = db.lifts[name] || [], last = sets[sets.length - 1], tr = trend(sets);
    const today = sets.filter(s => s.d === t).length;
    const arrow = tr === 1 ? `<span class="up">↑ 進步</span>・` : tr === -1 ? `<span class="down">↓ 退步</span>・` : tr === 0 ? "持平・" : "";
    return `<section class="lift"><header><b>${esc(name)}</b><small class="num">${arrow}${last ? `上次 ${last.kg} kg × ${last.reps}` : "還沒有紀錄"}${today ? `・今天 ${today} 組` : ""}</small></header>
      <form class="form" data-form="lift" data-name="${esc(name)}">
        <label>重量 kg<input name="kg" inputmode="decimal" value="${last ? last.kg : ""}"></label>
        <label>次數<input name="reps" inputmode="numeric" value="${last ? last.reps : ""}"></label>
        <button class="primary">記一組</button>
      </form></section>`;
  }).join("") + `<form class="form" data-form="newlift"><label>新增動作<input name="name" autocomplete="off"></label><button class="primary">新增</button></form>
    <p class="src">箭頭是最近一次和 2–4 週前相比（以重量和次數換算）</p>` + watchActs();
};

view.addEventListener("submit", e => {
  const f = e.target, kind = f.dataset.form;
  if (kind !== "lift" && kind !== "newlift") return;
  e.preventDefault();
  if (kind === "newlift") {
    const name = f.elements.name.value.trim();
    if (!name) return toast("請輸入動作名稱");
    if (LIFTS.concat(db.liftNames).includes(name)) return toast("已經有這個動作");
    db.liftNames.push(name);
  } else {
    const kg = parseFloat(f.elements.kg.value), reps = parseFloat(f.elements.reps.value);
    if (!kg || !reps) return toast("請輸入重量和次數");
    (db.lifts[f.dataset.name] ||= []).push({ d: todayIso(), kg, reps });
    (dayData(todayIso()).act ||= {}).lift = true; // 記了重量就算今天有重訓
  }
  save(); render(); sfx.ok(); toast("已記錄");
});
