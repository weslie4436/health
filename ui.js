// 畫面共用零件：點陣字、方塊條、會跑的數字、音效、提示。
import { r0 } from "./core.js?v=25";
import { state } from "./store.js?v=25";

export const $ = s => document.querySelector(s);
export const view = $("#view");
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// 用到才載入的大檔（食品資料庫、條碼辨識）
const loaded = {};
export const loadScript = src => (loaded[src] ||= new Promise((ok, no) => {
  const sc = document.createElement("script"); sc.src = src; sc.onload = ok;
  sc.onerror = () => { delete loaded[src]; no(new Error("load " + src)); };
  document.head.appendChild(sc);
}));
// 各頁把自己的畫法登記在這裡，任何地方都能叫 render()
export const pages = {};
export const render = () => { pages[state.tab](); animate(); };
// 背景更新用：正在打字就等打完再重畫，免得把輸入到一半的內容洗掉
let later = null;
export function refreshView() {
  clearTimeout(later);
  if (view.querySelector("input:focus")) later = setTimeout(refreshView, 1000); else render();
}

// ---------- 點陣字（5×7）與方塊條 ----------
const G = {
  0: "01110100011001110101110011000101110", 1: "00100011000010000100001000010001110", 2: "01110100010000100010001000100011111",
  3: "11110000010000101110000010000111110", 4: "00010001100101010010111110001000010", 5: "11111100001111000001000011000101110",
  6: "00110010001000011110100011000101110", 7: "11111000010001000100010000100001000", 8: "01110100011000101110100011000101110",
  9: "01110100011000101111000010001001100", "-": "00000000000000011111000000000000000",
  P: "11110100011000111110100001000010000", R: "11110100011000111110101001001010001", K: "10001100101010011000101001001010001",
  C: "01110100011000010000100001000101110", N: "10001110011010110011100011000110001", A: "01110100011000111111100011000110001",
  F: "11111100001000011110100001000010000", W: "10001100011000110101101011101110001", T: "11111001000010000100001000010000100",
  S: "01111100001000001110000010000111110", L: "10000100001000010000100001000011111", D: "11110100011000110001100011000111110"
};
// 把 5×7 字形放大成細點陣：筆畫當成連接相鄰亮點的線段，離線段夠近的小點才亮，
// 所以一筆有 k 顆點寬、斜線與轉角是圓順的。結果是每個字兩條 SVG 路徑（亮點、暗點），會快取。
const glyphCache = {};
function glyph(ch, k) {
  const key = ch + k; if (glyphCache[key]) return glyphCache[key];
  const W = ch === "." ? 1 : 5, bits = ch === "." ? "0000001" : (G[ch] || G["-"]);
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < 7 && bits[y * W + x] === "1";
  const segs = [];
  for (let y = 0; y < 7; y++) for (let x = 0; x < W; x++) if (at(x, y)) {
    segs.push([x, y, x, y]);
    if (at(x + 1, y)) segs.push([x, y, x + 1, y]);
    if (at(x, y + 1)) segs.push([x, y, x, y + 1]);
    if (at(x + 1, y + 1) && !at(x + 1, y) && !at(x, y + 1)) segs.push([x, y, x + 1, y + 1]);
    if (at(x - 1, y + 1) && !at(x - 1, y) && !at(x, y + 1)) segs.push([x, y, x - 1, y + 1]);
  }
  const dist = (px_, py, [x1, y1, x2, y2]) => {
    const dx = x2 - x1, dy = y2 - y1, t = dx || dy ? Math.max(0, Math.min(1, ((px_ - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(px_ - x1 - t * dx, py - y1 - t * dy);
  };
  let on = "", off = "";
  for (let hy = 0; hy < 7 * k; hy++) for (let hx = 0; hx < W * k; hx++) {
    const cx = (hx + 0.5) / k - 0.5, cy = (hy + 0.5) / k - 0.5, lit = segs.some(sg => dist(cx, cy, sg) <= 0.5);
    const d = `M${hx + 0.13} ${hy + 0.13}h.74v.74h-.74z`;
    lit ? (on += d) : (off += d);
  }
  return (glyphCache[key] = { w: W * k, h: 7 * k, on, off });
}
function px(str, cell, cls = "") {
  const k = cell >= 5 ? 3 : 2, pitch = (cell * 19 / 3) / (5 * k); // 字寬維持原本的 5 格＋4 縫
  return `<span class="px ${cls}" style="gap:${(cell * 1.2).toFixed(1)}px" aria-hidden="true">` + [...String(str)].map(ch => {
    const g = glyph(ch, k);
    return `<svg viewBox="0 0 ${g.w} ${g.h}" width="${(g.w * pitch).toFixed(1)}" height="${(g.h * pitch).toFixed(1)}"><path class="off" d="${g.off}"/><path class="on" d="${g.on}"/></svg>`;
  }).join("") + `</span>`;
}
export const code = c => px(c, 2.6, "bare code");
// 大數字用手機系統的粗體數字（像 iPhone 鎖定畫面）；代號字母仍用點陣
export const digits = (str, cell, cls = "") => `<span class="digits ${cls}" style="font-size:${Math.round(cell * 11)}px" aria-hidden="true">${str}</span>`;
// 會跑的大數字：畫面上先放終值，render 之後由 animate() 從上次的值跑到新值
export const count = (key, val, cell, cls = "") => `<span data-count="${key}" data-to="${val}" data-cell="${cell}" data-cls="${cls}">${digits(val, cell, cls)}</span><span class="sr">${val}</span>`;
const seen = {}; // 上次畫面的數值與亮格數，用來決定哪些格子是「新亮的」
export function bar(c, val, max, unit, rows, limit) {
  const n = Math.ceil(max / unit), full = Math.floor(val / unit), part = val % unit > 0;
  const cols = Math.min(Math.max(n, full + (part ? 1 : 0)), n + 6), was = seen["bar" + c] ?? 0;
  let h = "";
  for (let i = 0; i < cols; i++) {
    const lit = i < full, cls = lit || (i === full && part)
      ? `on${i >= was ? " new" : ""}${i >= n && limit ? " over" : ""}${lit ? "" : " part"}` : "";
    h += `<i class="${cls}" style="--i:${i};--d:${Math.max(0, i - was)}"></i>`.repeat(rows);
  }
  seen["bar" + c + ":next"] = full + (part ? 1 : 0);
  return `<div class="bar"><span class="lab">${code(c)}</span><div class="cells" style="grid-template-rows:repeat(${rows},7px)">${h}</div>
    ${rows > 1 ? "" : `<span class="val num ${val > max ? "over-text" : ""}">${r0(val)}/${max}</span>`}</div>`;
}
export const pips = (on, total) => `<span class="pips" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span><span class="sr">${on}</span>`;

// ---------- 介面音效：即時合成，沒有音檔（寫法承 MyPocket） ----------
const SND = "health.sound";
let actx = null, idle = null, sound = localStorage.getItem(SND) !== "off", touched = false;
function ac() {
  if (!sound || !touched) return null;
  if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; actx = new C(); }
  if (actx.state === "suspended") actx.resume();
  clearTimeout(idle); idle = setTimeout(() => actx.state === "running" && actx.suspend(), 2000);
  return actx;
}
function tone(freq, start, dur, { type = "square", gain = 0.03, to = null } = {}) {
  const a = ac(); if (!a) return;
  const t0 = a.currentTime + start, osc = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 3200; osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(lp).connect(g).connect(a.destination); osc.start(t0); osc.stop(t0 + dur + 0.02);
}
export const sfx = {
  fill: n => { for (let i = 0; i < Math.min(n, 9); i++) tone(700 + i * 70, i * 0.03, 0.035); }, // 方塊一格一格亮
  drain: () => tone(520, 0, 0.09, { to: 260 }),
  full: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.12 + i * 0.07, 0.12, { type: "triangle", gain: 0.05 })),
  tab: () => tone(480, 0, 0.04, { type: "triangle", gain: 0.04 }),
  ok: () => { tone(660, 0, 0.06); tone(990, 0.06, 0.1); },
  no: () => tone(200, 0, 0.12, { type: "sawtooth", gain: 0.02 })
};
const sndBtn = $("#snd"), sndLabel = () => (sndBtn.textContent = sound ? "音效 開" : "音效 關");
sndBtn.addEventListener("click", () => { sound = !sound; localStorage.setItem(SND, sound ? "on" : "off"); sndLabel(); touched = true; sfx.ok(); });
sndLabel();
addEventListener("pointerdown", () => (touched = true), { capture: true });

// render 之後：數字從舊值跑到新值、記下這次的亮格數、配音
function animate() {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden;
  view.querySelectorAll("[data-count]").forEach(el => {
    const key = el.dataset.count, to = +el.dataset.to, from = seen[key] ?? 0, cell = +el.dataset.cell, cls = el.dataset.cls;
    const dp = (el.dataset.to.split(".")[1] || "").length;
    seen[key] = to;
    if (still || from === to) return;
    const t0 = performance.now(), dur = 450;
    (function step(now) {
      const k = Math.min(1, (now - t0) / dur), v = from + (to - from) * (1 - (1 - k) ** 3);
      if (!el.isConnected) return;
      el.innerHTML = digits(k === 1 ? el.dataset.to : v.toFixed(dp), cell, cls);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  });
  for (const k of Object.keys(seen)) if (k.endsWith(":next")) {
    const base = k.slice(0, -5), d = seen[k] - (seen[base] ?? 0);
    if (base === "barPR" && seen[base] != null) d > 0 ? sfx.fill(d) : d < 0 && sfx.drain();
    seen[base] = seen[k]; delete seen[k];
  }
}

export function toast(msg) {
  const el = $("#toast"); el.textContent = msg; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
}
