// 畫面共用零件：會滾動的數字、換頁動態、音效、提示。
import { stir } from "./sea.js?v=32";
import { state } from "./store.js?v=32";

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
// iPhone 的鍵盤不會縮小版面，只會蓋住下半部：量它多高（--kb）讓抽屜往上讓，正在填的那格捲到看得見的地方
const vv = window.visualViewport, html = document.documentElement;
let kb = 0;
if (vv) vv.addEventListener("resize", () => {
  const h = Math.round(innerHeight - vv.height * vv.scale), up = h > (kb ? 40 : 100) ? h : 0; // 開與關的門檻不同，才不會來回跳
  if (Math.abs(up - kb) < 8) return;
  kb = up; html.style.setProperty("--kb", kb + "px"); html.classList.toggle("kb-up", !!kb);
  const el = document.activeElement; if (kb && el && el.closest(".sheet")) el.scrollIntoView({ block: "nearest" });
});
// 各頁把自己的畫法登記在這裡，任何地方都能叫 render()
export const pages = {};
export const render = how => { pages[state.tab](); animate(how); };
// 背景更新用：正在打字就等打完再重畫，免得把輸入到一半的內容洗掉
let later = null;
export function refreshView() {
  clearTimeout(later);
  if (view.querySelector("input:focus")) later = setTimeout(refreshView, 1000); else render();
}

// ---------- 會滾動的數字 ----------
// num(名稱, 值)：畫面先放終值；render 之後 animate() 發現跟上次不同，就一位一位滾過去。
// 樣式名含 from0＝第一次出現也從 0 滾上來；含 float＝變動時旁邊浮出「+45」。
export const num = (key, val, cls = "") => `<span class="reel ${cls}" data-num="${esc(key)}" data-to="${esc(val)}" aria-hidden="true">${esc(val)}</span><span class="sr">${esc(val)}</span>`;
const last = {}, run = {}; // last：上次的值；run：正在滾的（重畫後接著滾，不會跳）
const calm = matchMedia("(prefers-reduced-motion: reduce)"), value = s => parseFloat(String(s).replace(/,/g, "")) || 0, mod10 = n => ((n % 10) + 10) % 10;
function build(r) {
  r.el.innerHTML = r.cols.map(c => (c.ch ? `<s>${c.ch}</s>` : "<i><u>0</u><b></b><b></b></i>")).join(""); r.el.classList.add("hot");
  const is = r.el.querySelectorAll("i"); r.cols.filter(c => !c.ch).forEach((c, n) => (c.b = is[n].querySelectorAll("b"))); r.cols.forEach(turn);
}
function turn(c) {
  if (c.ch) return;
  const n = Math.floor(c.p), k = c.p - n;
  c.b[0].textContent = mod10(n); c.b[1].textContent = mod10(n + 1);
  c.b[0].style.transform = `translateY(${-k * 100}%)`; c.b[1].style.transform = `translateY(${(1 - k) * 100}%)`;
}
function roll(el, key, from, to) {
  const up = value(to) >= value(from), was = run[key] ? run[key].cols : [...String(from)].map(ch => ({ ch, p: +ch })), far = Math.abs(value(to) - value(from)) >= 20;
  const cols = [...to].map((ch, i) => {
    if (!/\d/.test(ch)) return { ch };
    const j = to.length - 1 - i, o = was[was.length - 1 - j], p = o && o.p >= 0 ? mod10(o.p) : 0, d = +ch;
    const go = up ? mod10(d - p) : -mod10(p - d); // 變多往上滾、變少往下滾
    return { p, to: Math.round(p + go) + (far && j === 0 ? (up ? 10 : -10) : 0), v: 0, wait: j * 0.045 };
  });
  run[key] = { el, cols, to }; build(run[key]);
  if (!ticking) { ticking = true; before = performance.now(); requestAnimationFrame(tick); }
}
let ticking = false, before = 0;
function tick(now) {
  const dt = Math.min(0.034, (now - before) / 1000); before = now;
  for (const [key, r] of Object.entries(run)) {
    let busy = false;
    for (const c of r.cols) {
      if (c.ch) continue;
      if ((c.wait -= dt) > 0) { busy = true; continue; }
      for (let n = 0; n < 2; n++) { c.v += ((c.to - c.p) * 105 - c.v * 15) * dt / 2; c.p += c.v * dt / 2; }
      if (Math.abs(c.to - c.p) > 0.004 || Math.abs(c.v) > 0.03) busy = true; else c.p = c.to;
      turn(c);
    }
    if (!busy) { r.el.textContent = r.to; r.el.classList.remove("hot"); delete run[key]; }
  }
  Object.keys(run).length ? requestAnimationFrame(tick) : (ticking = false);
}
// 單獨換一個數字（目標視窗用，不必整頁重畫）
export function setNum(el, val) {
  const key = el.dataset.num, to = String(val), from = last[key]; last[key] = el.dataset.to = to;
  if (el.nextElementSibling && el.nextElementSibling.className === "sr") el.nextElementSibling.textContent = to;
  if (run[key] && run[key].to === to) return;
  if (calm.matches || from == null || from === to) { delete run[key]; el.textContent = to; el.classList.remove("hot"); } else roll(el, key, from, to);
}
const jump = (el, key, to) => { delete run[key]; last[key] = to; el.textContent = to; };
export const jumpNum = (el, val) => { el.dataset.to = val; jump(el, el.dataset.num, String(val)); };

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
  fill: n => { for (let i = 0; i < Math.min(n, 7); i++) tone(360 + i * 62, i * 0.05, 0.07, { type: "sine", gain: 0.07, to: 620 + i * 90 }); }, // 水位上升：一串氣泡
  drain: () => tone(560, 0, 0.16, { type: "sine", gain: 0.06, to: 210 }),
  full: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.12 + i * 0.07, 0.12, { type: "triangle", gain: 0.05 })),
  tick: () => tone(900, 0, 0.02, { type: "sine", gain: 0.03 }),
  tab: () => tone(480, 0, 0.04, { type: "triangle", gain: 0.04 }),
  ok: () => { tone(660, 0, 0.06); tone(990, 0.06, 0.1); },
  no: () => tone(200, 0, 0.12, { type: "sawtooth", gain: 0.02 })
};
const sndBtn = $("#snd"), sndLabel = () => { sndBtn.classList.toggle("off", !sound); sndBtn.setAttribute("aria-pressed", sound); };
sndBtn.addEventListener("click", () => { sound = !sound; localStorage.setItem(SND, sound ? "on" : "off"); sndLabel(); touched = true; sfx.ok(); });
sndLabel();
addEventListener("pointerdown", () => (touched = true), { capture: true });

// render 之後：數字滾到新值、浮出差額、浪跟著動、配音。how：tab 換頁、next／prev 換日
let tap = null, seenDay = "";
addEventListener("pointerdown", e => (tap = { x: e.clientX, y: e.clientY, t: Date.now() }), { capture: true, passive: true });
const float = (el, d) => { const em = document.createElement("em"); em.className = "delta"; em.textContent = (d > 0 ? "+" : "−") + Math.abs(d); em.setAttribute("aria-hidden", "true"); em.addEventListener("animationend", () => em.remove()); el.after(em); };
function animate(how) {
  const still = calm.matches || document.hidden, same = seenDay === state.day; seenDay = state.day;
  for (const root of [view, $("#mini")]) root.querySelectorAll("[data-num]").forEach(el => {
    const key = el.dataset.num, to = el.dataset.to, first = last[key] == null, from = last[key] ?? (el.classList.contains("from0") ? "0" : null);
    if (run[key] && run[key].to === to && !still) { run[key].el = el; return build(run[key]); }
    if (key === "p" && last.p != null && same && last.p !== to) { // 蛋白質變動＝剛記了東西
      const d = value(to) - value(last.p); d > 0 ? sfx.fill(Math.ceil(d / 5)) : sfx.drain();
    }
    if (key === "kcal" && last.kcal != null && same && last.kcal !== to) { const d = value(to) - value(last.kcal), here = tap && Date.now() - tap.t < 800; stir(Math.min(0.9, 0.35 + Math.abs(d) / 700), here ? tap.x : innerWidth / 2, here ? tap.y : innerHeight / 3, d > 0 ? 16 : 5); }
    last[key] = to;
    if (still || from == null || from === to) return void delete run[key];
    if (el.classList.contains("float") && same && !first) float(el, Math.round((value(to) - value(from)) * 10) / 10);
    roll(el, key, from, to);
  });
  if (how && !still) view.animate([{ opacity: 0, transform: how === "tab" ? "translateY(14px)" : `translateX(${how === "next" ? 26 : -26}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" });
}

export function toast(msg) {
  const el = $("#toast"); el.textContent = msg; el.hidden = true; void el.offsetWidth; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
}
