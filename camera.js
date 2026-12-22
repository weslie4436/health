// 拍一下：同一個相機認條碼、拍標示、拍餐點。
import { r0, r1 } from "./core.js?v=32";
import { FOODS } from "./foods.js?v=32";
import { byId, dayData, db, save, state, todayIso } from "./store.js?v=32";
import { sync } from "./sync.js?v=32";
import { $, esc, jumpNum, loadScript, num, render, setNum, sfx, toast } from "./ui.js?v=32";

const scan = $("#scan"), video = $("#cam"), scanMsg = $("#scan-msg"), shot = $("#shot"), ai = $("#ai"), aiBody = $("#ai-body");
const AI_ERR = { no_key: "還沒設定 AI 金鑰", quota: "今天的免費額度用完了，晚點再試", busy: "AI 目前忙線，過一會再拍一次", no_sync: "要先開啟雲端同步", forbidden: "雲端還沒有你的資料，等同步完成再試" };
const AI_FIELDS = [["kcal", "大卡"], ["p", "蛋白質 g"], ["c", "碳水 g"], ["f", "脂肪 g"], ["na", "鈉 mg"], ["caf", "咖啡因 mg"]];
const KEYS = AI_FIELDS.map(x => x[0]), SUM = [["p", "蛋白質"], ["c", "碳水"], ["f", "脂肪"]];
let found = null, pending = "", pendingName = "", photo = ""; // pending：掃到但還沒有資料的條碼，下一張照片跟它綁在一起；photo：剛送去分析的那張
let reader = null, looking = false;
const stopCam = () => { reader && reader.reset(); reader = null; scan.hidden = true; };
const closeCam = () => { stopCam(); pending = pendingName = ""; };
function paintScan(msg) {
  scanMsg.textContent = msg;
  const link = $("#scan-link");
  link.hidden = !pending;
  if (!pending) return;
  const have = FOODS.filter(f => f.cat === "menu" || f.cat === "drink").concat(Object.values(db.custom).filter(f => f.own && !f.hidden));
  link.querySelector("select").innerHTML = `<option value="">選一個品項…</option>${have.map(f => `<option value="${f.id}">${esc(f.name)}（${esc(f.unit)}）</option>`).join("")}`;
}
export async function openCamera() {
  pending = pendingName = ""; looking = false; scan.hidden = false; paintScan("開啟相機中…");
  try {
    await loadScript("vendor/zxing.min.js");
    const Z = window.ZXing, F = Z.BarcodeFormat;
    const hints = new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E]], [Z.DecodeHintType.TRY_HARDER, true]]);
    if (scan.hidden) return;
    const mine = (reader = new Z.BrowserMultiFormatReader(hints, 200));
    await mine.decodeFromConstraints({ video: { facingMode: "environment", width: { ideal: 1920 } } }, video, res => {
      if (res && reader === mine && !pending && !looking) onCode(res.getText());
    });
    if (reader !== mine) return mine.reset(); // 相機開好前就關掉了
    if (!pending && !looking) paintScan("對準條碼會自動讀；標示或餐點按快門");
  } catch { if (!pending) paintScan("開不了相機。按「用手機相機或相簿」"); }
}
// 公開的 Open Food Facts：只送條碼數字出去
async function lookup(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,product_name_zh,nutriments,serving_size`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const p = (await r.json()).product, n = p && p.nutriments;
  if (!p) return null;
  const name = p.product_name_zh || p.product_name || "";
  if (!n || n["energy-kcal_100g"] == null) return { bare: true, name }; // 只有名字、沒有營養數字
  const per = n["energy-kcal_serving"] != null ? "serving" : "100g", v = k => +n[`${k}_${per}`] || 0;
  return { name, unit: per === "serving" ? p.serving_size || "一份" : "100 g",
    kcal: v("energy-kcal"), p: v("proteins"), f: v("fat"), c: v("carbohydrates"), na: v("sodium") * 1000, caf: v("caffeine") * 1000 };
}
async function onCode(code) {
  const id = db.barcodes[code];
  if (id && byId[id]) {
    stopCam(); pending = "";
    const items = dayData().items; items[id] = +((items[id] || 0) + 1).toFixed(2);
    if (byId[id].hidden) delete byId[id].hidden;
    save(); render(); sfx.ok(); return toast(`已加入 ${byId[id].name}`);
  }
  looking = true; paintScan("查詢中…"); sfx.tab();
  const mine = reader;
  let it = null; try { it = await lookup(code); } catch {}
  looking = false;
  if (scan.hidden || reader !== mine) return; // 查詢途中關掉或按了快門
  pending = code;
  if (it && !it.bare) { stopCam(); found = { kind: "off", code, items: [it] }; ai.hidden = false; return showFound(); }
  pendingName = (it && it.name) || "";
  paintScan("沒看過這個條碼。翻到營養標示，按快門"); // 相機不關
}

// 長邊縮到 1600，上傳快、小字的標示也夠讀
function toJpeg(src, w, h) {
  const k = Math.min(1, 1600 / Math.max(w, h)), c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}
async function analyse(image) {
  const code = pending, name = pendingName;
  photo = image; stopCam(); ai.hidden = false; found = null; aiBody.innerHTML = `<p class="empty">分析中…</p>`;
  try {
    const out = await sync.relay("/estimate", { mime: "image/jpeg", image });
    if (code && name && out.kind === "label" && out.items.length === 1) out.items[0].name = name;
    if (photo !== image || ai.hidden) return; // 等的時候關掉或換了一張
    found = { ...out, code }; showFound(); sfx.ok();
  } catch (e) {
    if (photo !== image || ai.hidden) return;
    sfx.no(); aiBody.innerHTML = `<p class="empty">${AI_ERR[e.message] || "分析失敗，請再試一次"}</p><button class="primary" data-ai="again">同一張再試</button><button class="ghost" data-ai="retry">重拍</button>`;
  }
}
const needSync = () => (sync.on ? false : (toast("要先開啟雲端同步（頁面最下面）"), true));
$("#snap").addEventListener("click", () => {
  if (needSync()) return;
  if (!video.videoWidth) return shot.click();
  analyse(toJpeg(video, video.videoWidth, video.videoHeight));
});
$("#album").addEventListener("click", () => { if (!needSync()) shot.click(); });
shot.addEventListener("change", async () => {
  const file = shot.files[0]; shot.value = "";
  if (!file) return;
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); analyse(toJpeg(img, img.width, img.height)); }
  catch { toast("這張照片讀不了"); }
  finally { URL.revokeObjectURL(url); }
});

const addBtns = () => `<div class="foot"><button class="ghost" data-ai="keep">只存起來</button><button class="primary" data-ai="add">加入${state.day === todayIso() ? "今天" : ` ${+state.day.slice(5, 7)}/${+state.day.slice(8)}`}</button></div>`;
// 餐點：整份記成一項。每樣只改公克數，大卡與營養照比例跟著變
function showMeal() {
  aiBody.innerHTML = `<input name="name" value="${esc(found.title || found.items[0].name)}" aria-label="名稱">
    <div class="meal-sum"><p class="meal"><span>約 ${num("ai-kcal", 0, "n-l")} 大卡</span>${found.pct ? `<small id="ai-range"></small>` : ""}</p>
    ${found.pct > 30 ? `<p class="warn">這張不太有把握，請對一下公克數</p>` : ""}
    <p class="meal-pcf">${SUM.map(([k, n]) => `<span>${n} ${num("ai-" + k, 0)} g</span>`).join("")}</p></div>
    <ul class="parts"><li class="cap" aria-hidden="true"><span>公克</span><span>大卡</span></li>${found.items.map((it, i) => `<li data-i="${i}">
      <label><input type="checkbox" name="use" checked><span>${esc(it.name)}${it.note ? `<small>${esc(it.note)}</small>` : ""}</span></label>
      <input name="g" inputmode="numeric" value="${it.g}" aria-label="${esc(it.name)}，公克"><b></b></li>`).join("")}</ul>
    ${addBtns()}`;
  tally(jumpNum);
}
function tally(show = setNum) {
  const sum = Object.fromEntries(KEYS.map(k => [k, 0])), parts = [];
  aiBody.querySelectorAll(".parts [data-i]").forEach(li => {
    const it = found.items[+li.dataset.i], g = Math.max(0, parseFloat(li.querySelector('[name="g"]').value) || 0), on = li.querySelector('[name="use"]').checked;
    li.classList.toggle("off", !on); li.querySelector("b").textContent = r0(it.kcal * g / it.g);
    if (!on || !g) return;
    for (const k of KEYS) sum[k] += (it[k] || 0) * g / it.g;
    parts.push(`${it.name} ${r0(g)} g`);
  });
  for (const k of ["kcal", "p", "c", "f"]) show(aiBody.querySelector(`[data-num="ai-${k}"]`), r0(sum[k]));
  if (found.pct) $("#ai-range").textContent = [-1, 1].map(s => r0(sum.kcal * (1 + s * found.pct / 100) / 10) * 10).join("–") + " 之間";
  return { sum, parts };
}
aiBody.addEventListener("input", e => { if (found && e.target.closest(".parts")) tally(); });
function storeMeal(eat) {
  const { sum, parts } = tally(), name = aiBody.querySelector('[name="name"]').value.trim() || "未命名餐點";
  if (!parts.length) return toast("沒有勾選任何一樣");
  put({ id: `own:${Date.now()}`, src: "est", unit: "份", name, parts: parts.join("、"), ...Object.fromEntries(KEYS.map(k => [k, "pcf".includes(k) ? r1(sum[k]) : r0(sum[k])])) }, eat);
  finish(eat ? `已加入 ${name}` : "已存到我的常吃");
}
function put(f, eat) {
  db.custom[f.id] = byId[f.id] = { cat: "out", own: true, ...f };
  if (eat) dayData().items[f.id] = 1;
  if (found.code && !db.barcodes[found.code]) db.barcodes[found.code] = f.id; // 同一個條碼下次直接加
}
const finish = say => { found = null; pending = pendingName = photo = ""; save(); ai.hidden = true; render(); sfx.ok(); toast(say); };

function showFound() {
  if (found.kind === "meal" && found.items.length && found.items.every(it => it.g > 0)) return showMeal();
  const from = found.kind === "label" ? "抄自標示，每份 " : found.kind === "off" ? "公開資料庫，請對一下包裝・" : found.kind === "hand" ? "照包裝填，" : "AI 估計，";
  aiBody.innerHTML = found.items.length ? found.items.map((it, i) => `<fieldset data-i="${i}">
      <label class="pick"><input type="checkbox" name="use" checked><input name="name" value="${esc(it.name)}" aria-label="名稱"></label>
      <small>${from}${esc(it.unit)}${it.note ? "・" + esc(it.note) : ""}</small>
      <div class="nums">${AI_FIELDS.map(([k, n]) => `<label>${n}<input name="${k}" inputmode="decimal" value="${r1(it[k] || 0)}"></label>`).join("")}</div>
    </fieldset>`).join("") + addBtns()
    : `<p class="empty">照片裡認不出食物或營養標示</p><button class="primary" data-ai="retry">再拍一次</button>`;
}
function store(eat) {
  let n = 0;
  aiBody.querySelectorAll("fieldset").forEach(fs => {
    const el = k => fs.querySelector(`[name="${k}"]`), it = found.items[+fs.dataset.i];
    if (!el("use").checked) return;
    put({ id: `own:${Date.now()}-${n++}`, src: found.kind === "label" || found.kind === "hand" ? "label" : "est", unit: it.unit || "份",
      name: el("name").value.trim() || it.name || "未命名食品", ...Object.fromEntries(KEYS.map(k => [k, Math.max(0, parseFloat(el(k).value) || 0)])) }, eat);
  });
  if (!n) return toast("沒有勾選任何品項");
  finish(eat ? `已加入 ${n} 項` : "已存到我的常吃");
}
ai.addEventListener("click", e => {
  const act = e.target.dataset.ai;
  if (e.target === ai || e.target.id === "ai-close") return (pending = pendingName = photo = "", ai.hidden = true);
  if (act === "again") return analyse(photo);
  if (act === "retry") { const code = pending || (found && found.code) || "", name = pendingName; ai.hidden = true; openCamera(); pending = code; pendingName = name; if (code) paintScan("翻到營養標示，按快門"); return; }
  if ((act === "add" || act === "keep") && found) (aiBody.querySelector(".parts") ? storeMeal : store)(act === "add");
});
scan.addEventListener("click", e => { if (e.target === scan || e.target.id === "scan-close") closeCam(); });
$("#scan-link select").addEventListener("change", e => { // 掃到的條碼就是清單裡已有的品項
  if (!e.target.value || !pending) return;
  const code = pending; db.barcodes[code] = e.target.value; pending = pendingName = ""; onCode(code);
});
$("#scan-hand").addEventListener("click", () => {
  found = { kind: "hand", code: pending, items: [{ name: pendingName, unit: "一份", kcal: 0, p: 0, f: 0, c: 0, na: 0, caf: 0 }] };
  stopCam(); ai.hidden = false; showFound();
});
$("#scan-form").addEventListener("submit", e => {
  e.preventDefault();
  const code = e.target.elements.code.value.replace(/\D/g, "");
  if (!/^\d{8,14}$/.test(code)) return toast("條碼是 8 到 14 位數字");
  e.target.reset(); pending = pendingName = ""; onCode(code);
});
document.addEventListener("visibilitychange", () => { if (document.hidden && !scan.hidden && !shot.files.length) { reader && reader.reset(); reader = null; scan.hidden = true; } });
