// 搜尋抽屜：常吃外食、自己存過的、衛福部食品資料庫，或手動輸入一筆。
import { r0 } from "./core.js?v=28";
import { FOODS } from "./foods.js?v=28";
import { byId, dayData, db, save } from "./store.js?v=28";
import { $, esc, loadScript, render, sfx, toast } from "./ui.js?v=28";

const sheet = $("#sheet"), q = $("#q"), results = $("#results");
// 衛福部食品營養成分資料庫：第一次開搜尋才載入（約 500 KB）
let gov = null;
async function loadGov() {
  if (gov) return;
  try { await loadScript("tfnd.js?v=28"); } catch { return toast("食品資料庫載入失敗"); }
  gov = window.TFND.foods.map(g => ({
    id: "t:" + g.id, cat: "db", per100: true, src: "gov", unit: "100 g",
    name: g.n + (g.st && g.st.split(",")[0].length <= 6 ? `（${g.st.split(",")[0]}）` : ""), key: (g.n + " " + g.al).toLowerCase(),
    kcal: g.kcal, p: g.p, f: g.f || 0, c: g.c || 0, na: g.na || 0, fe: g.fe || 0, note: g.cat
  }));
  if (!sheet.hidden) fill();
}
function rank(g, k) {
  const n = g.name.toLowerCase();
  return n === k ? 0 : n.startsWith(k) ? 1 : n.includes(k) ? 2 : 3;
}
function li(f) {
  const tag = f.src === "est" ? `<span class="est">估</span>` : "";
  const sub = f.per100 ? `衛福部・${esc(f.note)}・每 100 g・${r0(f.kcal)} 大卡・鈉 ${r0(f.na)} mg`
    : `${esc(f.unit)}・${r0(f.kcal)} 大卡・鈉 ${r0(f.na)} mg`;
  return `<li data-id="${f.id}"><div class="what"><b>${esc(f.name)}</b>${tag}<small>${sub}</small></div><div class="pcf">${["p", "c", "f"].map((k, i) => `<span class="${k}"><span class="sr">${["蛋白質", "碳水", "脂肪"][i]}</span>${r0(f[k] || 0)}</span>`).join("")}</div></li>`;
}
function fill() {
  const k = q.value.trim().toLowerCase();
  const order = { out: 0, db: 1, menu: 2, drink: 3 };
  const mine = FOODS.concat(Object.values(db.custom).filter(f => f.own))
    .filter(f => !k || f.name.toLowerCase().includes(k)).sort((a, b) => order[a.cat] - order[b.cat]);
  let more = [];
  if (k && gov) more = gov.filter(g => g.key.includes(k)).sort((a, b) => rank(a, k) - rank(b, k)).slice(0, 40);
  const note = k && !gov ? `<li><div class="what"><small>正在載入食品資料庫…</small></div></li>` : "";
  results.innerHTML = (mine.length + more.length)
    ? mine.map(li).join("") + more.map(li).join("") + note
    : `<li><div class="what"><small>${k ? "找不到，可換個說法或按「拍一下」新增" : ""}</small></div></li>${note}`;
}
export function openSearch() { sheet.hidden = false; q.value = ""; loadGov(); fill(); q.focus(); }
const closeSheet = () => (sheet.hidden = true);
q.addEventListener("input", fill);
$("#sheet-close").addEventListener("click", closeSheet);
sheet.addEventListener("click", e => { if (e.target === sheet) closeSheet(); });
results.addEventListener("click", e => {
  const li = e.target.closest("li[data-id]"); if (!li) return;
  const id = li.dataset.id;
  if (!byId[id]) { // 資料庫食物：存一份快照，之後不依賴資料庫
    const g = gov.find(x => x.id === id);
    db.custom[id] = byId[id] = { id, cat: "db", per100: true, src: "gov", unit: "100 g", name: g.name, kcal: g.kcal, p: g.p, f: g.f, c: g.c, na: g.na, note: g.note };
  }
  const items = dayData().items, step = byId[id].per100 ? 0.5 : 1;
  items[id] = +((items[id] || 0) + (byId[id].per100 && !items[id] ? 1 : step)).toFixed(2);
  save(); closeSheet(); render(); toast(`已加入 ${byId[id].name}`);
});

$("#own").addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target, name = f.elements.name.value.trim(), kcal = parseFloat(f.elements.kcal.value), p = parseFloat(f.elements.p.value), n = k => Math.max(0, parseFloat(f.elements[k].value) || 0);
  if (!name || !(kcal >= 0) || !(p >= 0)) return toast("請輸入名稱、大卡和蛋白質");
  const id = "own:" + Date.now();
  db.custom[id] = byId[id] = { id, cat: "out", own: true, src: "est", unit: "份", name, kcal, p, f: n("f"), c: n("c"), na: 0 };
  dayData().items[id] = 1;
  f.reset(); save(); closeSheet(); render(); sfx.ok(); toast(`已加入 ${name}`);
});
