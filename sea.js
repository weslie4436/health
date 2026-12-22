// 會動的部分：海浪底圖（上淺下深、往下捲就往深處走）、往上飄的微粒；三個水槽在 tanks.js，由這裡的迴圈一起推動。
// 一個迴圈畫全部；切到背景、開相機時停下來；系統設定「減少動態效果」時只畫靜止的一張。
import { drawTanks } from "./tanks.js?v=29";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const cv = document.querySelector("#sea"), g = cv.getContext("2d", { alpha: false });
const TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- 底圖 ----------
const DEPTH = [[34, 116, 97], [19, 84, 74], [11, 57, 54], [6, 35, 36], [3, 18, 20]]; // 由淺至深
function tint(k, add = 0) {
  const x = clamp(k, 0, 1) * (DEPTH.length - 1), i = Math.min(DEPTH.length - 2, Math.floor(x)), c = DEPTH[i].map((v, n) => Math.round(lerp(v, DEPTH[i + 1][n], x - i) + add));
  return `rgb(${c})`;
}
const LAYERS = 11, STEP = 0.155; // 幾層浪、每層隔幾個螢幕高
let W = 0, H = 0, cam = 0, energy = 0, clock = 0, motes = [], sparks = [], rings = [];
const glow = document.createElement("canvas"); glow.width = glow.height = 32;
{ const c = glow.getContext("2d"), r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "rgba(233,255,246,1)"); r.addColorStop(0.22, "rgba(190,250,226,.75)"); r.addColorStop(1, "rgba(140,240,205,0)"); c.fillStyle = r; c.fillRect(0, 0, 32, 32); }

const mote = anywhere => ({ x: Math.random() * W, y: anywhere ? Math.random() * H : H + 10, r: 1.4 + Math.random() ** 2 * 4.2, v: 9 + Math.random() * 22, s: Math.random() * TAU, a: 0.25 + Math.random() * 0.55 });
function size() {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (!w || !h) return;
  cv.width = Math.round(w * d); cv.height = Math.round(h * d); g.setTransform(d, 0, 0, d, 0, 0);
  W = w; H = h; motes = Array.from({ length: clamp(Math.round(w * h / 6500), 36, 120) }, () => mote(true));
  if (calm.matches) paint();
}
function wave(i, y0, x) {
  const amp = (8 + i * 0.9) * (1 + energy * 0.9), t = clock;
  let y = y0 + Math.sin(t * 0.23 + i * 1.3) * 5
    + amp * Math.sin(x * 0.0105 + i * 1.7 + t * (0.4 + i * 0.025) * (i % 2 ? 1 : -1))
    + amp * 0.5 * Math.sin(x * 0.023 - t * 0.6 + i * 2.3) + amp * 0.22 * Math.sin(x * 0.047 + t * 0.7 + i);
  for (const r of rings) { // 點下去的地方往外推一圈
    const dx = Math.abs(x - r.x), near = Math.exp(-(((y0 - r.y) / 170) ** 2)), age = r.t;
    y -= r.p * 15 * near * Math.exp(-age * 1.5) * Math.cos((dx - age * 150) / 24) * Math.exp(-(((dx - age * 150) / 70) ** 2));
  }
  return y;
}
function sea() {
  const top = cam * STEP * (LAYERS - 5) * H, step = W > 700 ? 18 : 10;
  g.globalCompositeOperation = "source-over";
  g.fillStyle = tint(top / (LAYERS * STEP * H)); g.fillRect(0, 0, W, H);
  for (let i = 0; i < LAYERS; i++) {
    const y0 = (0.05 + i * STEP) * H - top;
    if (y0 > H + 40 || y0 + STEP * H < -60) continue;
    const k = (i + 1) / LAYERS, f = g.createLinearGradient(0, y0 - 14, 0, y0 + STEP * H * 1.05);
    f.addColorStop(0, tint(k, 20)); f.addColorStop(0.28, tint(k, 6)); f.addColorStop(1, tint(k + 0.03));
    g.beginPath();
    for (let x = -step; x <= W + step; x += step) g.lineTo(x, wave(i, y0, x));
    g.strokeStyle = `rgba(196,255,233,${(0.17 * (1 - k) + 0.035).toFixed(3)})`; g.lineWidth = 2; g.stroke();
    g.lineTo(W + step, H + 60); g.lineTo(-step, H + 60); g.closePath(); g.fillStyle = f; g.fill();
  }
}
function drift(dt) {
  g.globalCompositeOperation = "lighter";
  for (const m of motes) {
    m.y -= m.v * (1 + energy * 1.6) * dt; m.s += dt;
    if (m.y < -12) Object.assign(m, mote(false));
    const x = m.x + Math.sin(m.s * 0.7) * 9, edge = clamp(m.y / (H * 0.16), 0, 1) * clamp((H - m.y) / 60, 0, 1);
    g.globalAlpha = m.a * edge * (0.72 + 0.28 * Math.sin(m.s * 1.9)); g.drawImage(glow, x - m.r, m.y - m.r, m.r * 2, m.r * 2);
  }
  for (const s of sparks) {
    s.t += dt; s.y -= s.v * dt; s.v *= 1 - 0.9 * dt; s.x += (s.vx + Math.sin(s.t * 5 + s.s) * 12) * dt;
    const k = clamp(1 - s.t / s.life, 0, 1); g.globalAlpha = k; g.drawImage(glow, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
  }
  sparks = sparks.filter(s => s.t < s.life); g.globalAlpha = 1;
}
function paint(dt = 0) { sea(); drift(dt); }

// 擾動：n 是這次的力道（0–1）；有給座標就從那裡推開並冒出微粒
export function stir(n = 0.4, x, y, up = 0) {
  if (calm.matches) return;
  energy = Math.min(1.4, energy + n);
  if (x != null) { rings.push({ x, y, p: clamp(n * 1.6, 0.4, 1.5), t: 0 }); if (rings.length > 4) rings.shift(); }
  for (let i = 0; i < up; i++) sparks.push({ x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 18, vx: (Math.random() - 0.5) * 30, v: 90 + Math.random() * 190, r: 2 + Math.random() * 5, s: Math.random() * TAU, t: 0, life: 0.9 + Math.random() * 0.9 });
}

// ---------- 迴圈 ----------
let last = 0, acc = 0, wet = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (document.hidden || !W || !document.querySelector("#scan").hidden) return;
  energy *= Math.exp(-dt * 0.9); clock += dt * (1 + energy * 0.8);
  rings.forEach(r => (r.t += dt)); rings = rings.filter(r => r.t < 3);
  cam += (clamp(scrollY / 1500, 0, 1) - cam) * Math.min(1, dt * 4);
  if (scrollY < 700 && (wet += dt) >= 0.012) { drawTanks(wet); wet = 0; } // 捲過去就不用畫；螢幕再快，水一秒算 60 次左右就夠
  if ((acc += dt) >= 0.031) { paint(acc); acc = 0; } // 底圖慢，一秒 30 格就夠，省電
}
size(); new ResizeObserver(() => { if (cv.clientWidth !== W || Math.abs(cv.clientHeight - H) > 1) size(); }).observe(cv);
if (calm.matches) addEventListener("scroll", () => { cam = clamp(scrollY / 1500, 0, 1); paint(); }, { passive: true });
else { requestAnimationFrame(frame); addEventListener("pointerdown", e => stir(0.12, e.clientX, e.clientY), { passive: true }); }
