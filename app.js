// 進入點：載入各頁、分頁切換、雲端同步狀態。
import "./today.js?v=32";
import "./body.js?v=32";
import "./lift.js?v=32";
import { db, onSave, replaceDb, state } from "./store.js?v=32";
import { sync } from "./sync.js?v=32";
import { $, refreshView, render, sfx, toast } from "./ui.js?v=32";
import { refreshWatch, startWatch } from "./watch.js?v=32";

document.querySelector(".tabs").addEventListener("click", e => {
  const b = e.target.closest("[data-tab]"); if (!b) return;
  state.tab = b.dataset.tab; sfx.tab();
  document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
  scrollTo(0, 0); render("tab"); $("#mini").classList.remove("show");
});

const cloud = $("#cloud");
const CLOUD_TEXT = { off: "雲端未開啟", syncing: "同步中…", ok: "雲端已同步", offline: "離線，連上後再同步", unsupported: "這個瀏覽器不支援雲端同步" };
function paintCloud(s) {
  cloud.innerHTML = `・${CLOUD_TEXT[s]}` + (s === "off" ? `<button data-cloud="enable">開啟雲端同步</button>`
    : sync.on ? `<button data-cloud="link">複製鑰匙連結</button>` : "");
}
cloud.addEventListener("click", async e => {
  const act = e.target.dataset.cloud; if (!act) return;
  if (act === "enable") { await sync.enable(); return toast(sync.status === "ok" ? "已開啟，資料已加密上傳" : "已開啟，連上網路後會上傳"); }
  try { await navigator.clipboard.writeText(sync.link); toast("已複製。這條連結就是鑰匙，別外傳"); }
  catch { toast("複製失敗，請直接複製網址列"); }
});

render();
onSave(sync.changed);
sync.start({ get: () => db, set(next) { replaceDb(next); refreshView(); refreshWatch(); }, onStatus: paintCloud }).then(startWatch);
