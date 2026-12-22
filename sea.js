// 會動的部分：海浪底圖（上淺下深、往下捲就往深處走）、往上飄的微粒、三個水槽。
// 一個迴圈畫全部；切到背景、開相機時停下來；系統設定「減少動態效果」時只畫靜止的一張。
import { level, tilt } from "./tilt.js?v=28";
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

// ---------- 水槽：蛋白質、碳水、脂肪 ----------
const HUE = [[31, 169, 122], [58, 143, 214], [185, 143, 47]], CORAL = [255, 143, 112], GOAL = 0.76; // 目標線在水槽的 76% 高，上面留給超過的量
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const tc = document.createElement("canvas"), tg = tc.getContext("2d"); tc.setAttribute("aria-hidden", "true");
const cells = HUE.map((c, i) => ({ c, cap: i > 0, v: 0, d: 0, to: 0, end: 0, endTo: 0, slosh: 0, a: 0, ad: 0, bub: Array.from({ length: 5 }, (_, n) => ({ x: Math.random(), y: n / 5, r: 0.8 + Math.random() * 1.6, v: 0.09 + Math.random() * 0.14 })) }));
let tw = 0, th = 0;
export function setTanks(host, list) { // list：[{ now, goal, end }]，end 沒有就填 null
  host.prepend(tc);
  const d = Math.min(devicePixelRatio || 1, 2); tw = host.clientWidth; th = host.clientHeight;
  if (tc.width !== Math.round(tw * d) || tc.height !== Math.round(th * d)) { tc.width = Math.round(tw * d); tc.height = Math.round(th * d); }
  tg.setTransform(d, 0, 0, d, 0, 0);
  const lv = (v, goal) => Math.min(0.985, (v / Math.max(1, goal)) * GOAL);
  list.forEach((x, i) => {
    const t = cells[i], to = lv(x.now, x.goal);
    t.slosh = Math.min(1.3, t.slosh + Math.abs(to - t.to) * 3.2); t.to = to; t.endTo = x.end == null ? 0 : lv(x.end, x.goal);
    if (calm.matches) { t.v = to; t.end = t.endTo; t.slosh = 0; }
  });
  tanks(0);
}
function tanks(dt) {
  if (!tc.isConnected || !tw) return;
  const gap = 8, w = (tw - gap * 2) / 3, r = 14;
  tg.clearRect(0, 0, tw, th);
  cells.forEach((t, i) => {
    for (let n = 0; n < 2; n++) { // 彈簧：會晃一下才停；水面角度也是，三槽快慢差一點才不會像同一塊板子
      const h = dt / 2; t.d += ((t.to - t.v) * 42 - t.d * 6.2) * h; t.v += t.d * h;
      t.ad += ((tilt.to - t.a) * (54 + i * 7) - t.ad * 5.4) * h; t.a += t.ad * h;
    }
    t.slosh = Math.max(t.slosh, Math.min(0.5, Math.abs(t.ad) * 0.16)); // 晃得快，浪就大
    t.end += (t.endTo - t.end) * Math.min(1, dt * 5); t.slosh *= Math.exp(-dt * 1.25);
    const s = Math.tan(clamp(t.a, -1.2, 1.2)), flat = lv => { const c = th - level(lv, s, w, th); return x => c - (x - w / 2) * s; }; // 歪著的水面，水量不變
    const x0 = i * (w + gap), now = flat(Math.max(0, t.v)), amp = t.v > 0.004 ? 1.7 + t.slosh * 8 : 0;
    const surf = (x, back) => now(x) + amp * Math.sin(x * 0.062 + clock * (back ? -1.5 : 1.9) + i * 2 + (back ? 2 : 0)) + amp * 0.55 * Math.sin(x * 0.12 - clock * 2.6 + i) + (x - w / 2) * t.slosh * 0.13 * Math.sin(clock * 6 + i);
    tg.save(); tg.beginPath(); tg.roundRect(x0, 0, w, th, r); tg.clip(); tg.translate(x0, 0);
    tg.fillStyle = "rgba(2,16,17,.5)"; tg.fillRect(0, 0, w, th);
    if (t.end > t.v + 0.01) { // 照菜單吃完會到的位置
      const y = flat(t.end); tg.fillStyle = rgba(t.c, 0.2); tg.beginPath(); tg.moveTo(0, y(0)); tg.lineTo(w, y(w)); tg.lineTo(w, th * 3); tg.lineTo(0, th * 3); tg.fill();
      tg.strokeStyle = rgba(t.c, 0.95); tg.lineWidth = 1.5; tg.setLineDash([4, 4]); tg.lineDashOffset = -clock * 5; tg.beginPath(); tg.moveTo(0, y(0)); tg.lineTo(w, y(w)); tg.stroke(); tg.setLineDash([]);
    }
    if (amp) {
      const body = back => { tg.beginPath(); for (let x = -4; x <= w + 4; x += 4) tg.lineTo(x, surf(x, back)); tg.lineTo(w + 4, th * 3); tg.lineTo(-4, th * 3); tg.closePath(); };
      const f = tg.createLinearGradient(0, Math.max(0, Math.min(now(0), now(w))) - 6, 0, th); f.addColorStop(0, rgba(t.c, 0.95)); f.addColorStop(1, rgba(t.c, 0.42));
      body(true); tg.fillStyle = rgba(t.c, 0.4); tg.fill(); body(false); tg.fillStyle = f; tg.fill();
      if (t.cap && t.v > GOAL + 0.012) { tg.save(); tg.clip(); tg.fillStyle = rgba(CORAL, 0.8); const y = flat(GOAL); tg.beginPath(); tg.moveTo(0, y(0)); tg.lineTo(w, y(w)); tg.lineTo(w, -th * 2); tg.lineTo(0, -th * 2); tg.fill(); tg.restore(); }
      tg.fillStyle = "rgba(235,255,247,.4)";
      for (const b of t.bub) { b.y += b.v * dt * (1 + t.slosh * 2); if (b.y > 1) b.y = 0; const bx = 6 + b.x * (w - 12) + Math.sin(clock * 1.6 + b.x * 9) * 2, deep = Math.min(th, th - now(bx)); if (deep > 14) { tg.globalAlpha = Math.sin(b.y * Math.PI); tg.beginPath(); tg.arc(bx, th - b.y * deep, b.r, 0, TAU); tg.fill(); } }
      tg.globalAlpha = 1; tg.beginPath(); for (let x = -4; x <= w + 4; x += 4) tg.lineTo(x, surf(x)); tg.strokeStyle = "rgba(236,255,248,.75)"; tg.lineWidth = 1.5; tg.stroke();
    }
    const y = th * (1 - GOAL); tg.strokeStyle = "rgba(233,251,244,.7)"; tg.lineWidth = 1.5; // 目標線刻在杯子上，不跟著水歪；左右兩小段，不擋數字
    for (const [a, b] of [[0, 12], [w - 12, w]]) { tg.beginPath(); tg.moveTo(a, y); tg.lineTo(b, y); tg.stroke(); }
    tg.restore(); tg.strokeStyle = "rgba(196,245,226,.2)"; tg.lineWidth = 1; tg.beginPath(); tg.roundRect(x0 + 0.5, 0.5, w - 1, th - 1, r); tg.stroke();
  });
}

// ---------- 迴圈 ----------
let last = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  if (document.hidden || !W || !document.querySelector("#scan").hidden) return;
  energy *= Math.exp(-dt * 0.9); clock += dt * (1 + energy * 0.8);
  rings.forEach(r => (r.t += dt)); rings = rings.filter(r => r.t < 3);
  cam += (clamp(scrollY / 1500, 0, 1) - cam) * Math.min(1, dt * 4);
  if (scrollY < 700) tanks(dt); // 捲過去就不用畫
  if ((acc += dt) >= 0.031) { paint(acc); acc = 0; } // 底圖慢，一秒 30 格就夠，省電
}
size(); new ResizeObserver(() => { if (cv.clientWidth !== W || Math.abs(cv.clientHeight - H) > 1) size(); }).observe(cv);
if (calm.matches) addEventListener("scroll", () => { cam = clamp(scrollY / 1500, 0, 1); paint(); }, { passive: true });
else { requestAnimationFrame(frame); addEventListener("pointerdown", e => stir(0.12, e.clientX, e.clientY), { passive: true }); }
