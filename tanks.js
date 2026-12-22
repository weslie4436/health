// 三個水槽：蛋白質、碳水、脂肪。水怎麼動在 water.js 算，這裡管倒水、放水、把水畫出來。
// 兩層畫布：下層是杯底和「照菜單吃完會到哪」的淡色水位；上層用顯示卡畫水。
// 沒有顯示卡、或手機開了「減少動態效果」時，水直接在下層畫成靜止的水位。
import { cut, feel } from "./tilt.js?v=32";
import { CALM, Water } from "./water.js?v=32";

const HUE = [[31, 169, 122], [58, 143, 214], [185, 143, 47]], CORAL = [255, 143, 112], GOAL = 0.76; // 目標線在水槽的 76% 高（app.css 的刻度同一個數字），上面留給超過的量
const GAP = 8, ROUND = 14, CELL = 6.2, PULL = 6000, PAD = 4, FULL = 150, REST = 1, LONG = 8; // 間距、圓角、一格幾點、一倍重力每秒加速幾點、貼圖外圈、貼圖裡「滿」是多少、安靜幾秒算停了、手機幾秒沒動就一定算停了
const calm = matchMedia("(prefers-reduced-motion: reduce)"), rgba = (c, a) => `rgba(${c},${a})`, layer = () => { const c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); return c; };
const under = layer(), ctx = under.getContext("2d"), over = layer();
export const tanks = HUE.map((c, i) => ({ c, cap: i > 0, v: 0, end: 0, endTo: 0, w: null, want: 0, goal: 0, rate: 0, owe: 0, still: 0, idle: 0, held: [0, 0] }));
let tw = 0, th = 0, one = 0, dpr = 1, clock = 0, gl = null, up = [0, -1];

// ---------- 顯示卡 ----------
const SEE = `
uniform vec2 size; uniform float px;
float glass(vec2 q) { vec2 e = abs(q - size * .5) - size * .5 + ${ROUND}.; return clamp(.5 - (length(max(e, 0.)) + min(max(e.x, e.y), 0.) - ${ROUND}.) / px, 0., 1.); }`;
const BODY = [`attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x, 1. - p.y) * .5 + vec2(.5, 0.); gl_Position = vec4(p, 0., 1.); }`, `precision highp float;
varying vec2 uv; uniform sampler2D map; uniform vec2 grid, up; uniform vec3 hue, coral; uniform float rest, t; ${SEE}
vec3 look(vec2 q) { // 平滑取樣，水面才不會一格一格的
  vec2 g = q / size * (grid - ${2 * PAD}.) + ${PAD}., i = floor(g - .5) + .5, a = g - i, b = 1. - a;
  vec2 w0 = b * b * b / 6., w3 = a * a * a / 6., w1 = (4. - 6. * a * a + 3. * a * a * a) / 6., s = w0 + w1, l = (i - 1. + w1 / s) / grid, h = (i + 1. + w3 / (1. - s)) / grid;
  return mix(mix(texture2D(map, h).rgb, texture2D(map, vec2(l.x, h.y)).rgb, s.x), mix(texture2D(map, vec2(h.x, l.y)).rgb, texture2D(map, l).rgb, s.x), s.y) * ${(255 / FULL).toFixed(4)};
}
void main() {
  vec2 q = uv * size; float g = glass(q), s = dot(q, vec2(-up.y, up.x));
  q += up * (sin(s * .062 + t * 1.9) * .8 + sin(s * .12 - t * 2.6) * .45); // 靜止時水面也輕輕起伏
  vec3 d = look(q); vec2 n = vec2(look(q + vec2(1.2, 0.)).r - look(q - vec2(1.2, 0.)).r, look(q + vec2(0., 1.2)).r - look(q - vec2(0., 1.2)).r) / 2.4;
  float l = length(n) + 1e-4, far = (d.r - .5) / l, a = clamp(far / px + .5, 0., 1.), sky = max(0., -dot(n, up) / l); // far：離水面幾點；sky：這塊水面多朝上
  float deep = clamp((rest - dot(q - size * .5, up)) / size.y, 0., 1.), froth = clamp(d.b, 0., 1.);
  vec3 c = mix(hue, coral, clamp(d.g / max(d.r, .05), 0., 1.)), lit = c * mix(1.04, .74, deep);
  float skin = 1. - smoothstep(.55, .92, d.r); lit += c * .34 * skin * sky; // 靠近水面的一層透光
  lit = mix(lit, mix(c, vec3(.93, 1., .97), .72), froth * .62);
  lit = mix(lit, vec3(.93, 1., .97), smoothstep(2., .8, far) * skin * (.34 + .5 * sky));
  gl_FragColor = vec4(lit, 1.) * mix(.95, .66, deep * (1. - froth)) * a * g;
}`];
// 泡泡：p 是位置、半徑、泡在水裡多深（0–1）
const DOTS = [`attribute vec4 p; uniform float dpr; varying vec4 o; varying float s; ${SEE}
void main() { o = p; s = p.z * 2. + 2.; gl_PointSize = s * dpr; gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.); }`, `precision highp float;
varying vec4 o; varying float s; uniform vec3 hue; uniform vec2 up; ${SEE}
void main() {
  vec2 q = (gl_PointCoord - .5) * s; float r = o.z, d = r - length(q), foam = 1. - o.w, rim = smoothstep(1.5, .3, d), shine = smoothstep(.34 * r, .1 * r, length(q - (up + vec2(up.y, -up.x) * .8) * r * .36));
  gl_FragColor = vec4(mix(hue, vec3(.95, 1., .98), .84), 1.) * min(mix(.14, .46, foam) + rim * .41 + shine * .5, .95) * clamp(d / px + .5, 0., 1.) * glass(o.xy + q);
}`];
function start() {
  const g = over.getContext("webgl", { antialias: false, depth: false, stencil: false, powerPreference: "low-power" }); if (!g) return null;
  const make = ([v, f]) => {
    const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, "precision highp float;" + v], [g.FRAGMENT_SHADER, f]]) { const o = g.createShader(k); g.shaderSource(o, s); g.compileShader(o); g.attachShader(p, o); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) { if (!g.isContextLost()) console.error("水槽畫不出來", g.getProgramInfoLog(p), ...g.getAttachedShaders(p).map(s => g.getShaderInfoLog(s))); return null; }
    const u = {}; for (let i = g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i--;) { const n = g.getActiveUniform(p, i).name; u[n] = g.getUniformLocation(p, n); }
    return { p, u, at: n => g.getAttribLocation(p, n) };
  };
  const body = make(BODY), dots = make(DOTS); if (!body || !dots) return null;
  const quad = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, quad); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const map = tanks.map(() => { const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, k, v); return t; });
  g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
  return { g, body, dots, quad, map, buf: g.createBuffer(), pts: new Float32Array(0) };
}
// 切到別的 App 時顯示卡可能被收走：先退回靜止的水位，還回來再繼續（不藏起來的話瀏覽器會蓋一塊白的）
over.addEventListener("webglcontextlost", e => { e.preventDefault(); gl = null; over.hidden = true; });
over.addEventListener("webglcontextrestored", () => { gl = start(); over.hidden = !gl; });

// ---------- 水量 ----------
let host = null, list = [];
export function setTanks(el, data) { host = el; list = data; host.prepend(under, over); place(); } // data：[{ now, goal, end }]，end 沒有就填 null
new ResizeObserver(() => under.isConnected && place()).observe(under); // 手機轉向
function place() {
  const d = devicePixelRatio || 1, w = host.clientWidth, h = host.clientHeight, fresh = w !== tw || h !== th || d !== dpr;
  if (fresh) {
    tw = w; th = h; dpr = d; one = (tw - GAP * 2) / 3; const k = Math.min(d, 3);
    under.width = over.width = Math.round(tw * k); under.height = over.height = Math.round(th * k);
    if (!calm.matches) gl ||= start();
  }
  if (!tw || !th) return;
  const lv = (v, goal) => Math.min(0.985, (v / Math.max(1, goal)) * GOAL);
  list.forEach((x, i) => {
    const t = tanks[i], v = lv(x.now, x.goal), had = t.w && t.w.n; t.v = v; t.endTo = x.end == null ? 0 : lv(x.end, x.goal);
    if (calm.matches) t.end = t.endTo;
    if (!t.w || fresh) { // 換了大小（轉方向、換裝置寬度）：重做一個，水直接在裡面
      const nx = Math.round(one / CELL), ny = Math.round(th / CELL); t.w = new Water(nx, ny, (ROUND * nx) / one); t.goal = t.w.count(GOAL); shape(t); if (had) t.w.fill(t.w.count(v));
    }
    const want = t.w.count(v); if (want !== t.want) { t.want = want; t.still = 0; } t.rate = Math.max(360, Math.abs(want - t.w.n) / 0.85);
  });
  drawTanks(0);
}
function shape(t) { // 貼圖的大小，以及裝滿時每一點是多少（靠近瓶壁的地方比較少，要除回來，水才會貼著玻璃）
  const { w } = t, W = w.nx * 2 + PAD * 2, H = w.ny * 2 + PAD * 2, m = W * H; Object.assign(t, { W, H, map: new Float32Array(m * 3), full: new Float32Array(m), pix: new Uint8Array(m * 4).fill(255) });
  for (let j = 0; j < w.ny * 2; j++) for (let i = 0; i < w.nx * 2; i++) { const x = 1.25 + i / 2, y = 1.25 + j / 2; if (w.inside(x, y)) spot(t, x, y, 1, 0, 0); }
  for (let i = 0; i < m; i++) t.full[i] = 1 / Math.max(0.5, t.map[i * 3]);
}
// 一顆水粒：a 是水、b 是超過的顏色、c 是空氣。靠近瓶壁的在牆外補一顆倒影，水才會貼著玻璃，不會縮成一條縫
function spot(t, x, y, a, b, c) {
  const { nx, ny, r } = t.w, cx = x < 1 + r ? 1 + r : x > nx + 1 - r ? nx + 1 - r : 0, cy = y < 1 + r ? 1 + r : y > ny + 1 - r ? ny + 1 - r : 0; blot(t, x, y, a, b, c);
  if (cx && cy) { const d = Math.hypot(x - cx, y - cy), k = (2 * r) / d - 1; if (d > r - 1) blot(t, cx + (x - cx) * k, cy + (y - cy) * k, a, b, c); }
  else if (cx && (x < 2 || x > nx)) blot(t, x < 2 ? 2 - x : 2 * nx + 2 - x, y, a, b, c); else if (cy && (y < 2 || y > ny)) blot(t, x, y < 2 ? 2 - y : 2 * ny + 2 - y, a, b, c);
}
function line(m, o, a, b, c, d, p, q, s) { m[o] += a * p; m[o + 1] += a * q; m[o + 2] += a * s; m[o + 3] += b * p; m[o + 4] += b * q; m[o + 5] += b * s; m[o + 6] += c * p; m[o + 7] += c * q; m[o + 8] += c * s; m[o + 9] += d * p; m[o + 10] += d * q; m[o + 11] += d * s; }
function blot(t, X, Y, p, q, s) { // 把一顆水粒暈開到旁邊 4×4 點
  const { W, map } = t, a = (X - 1) * 2 + PAD - 0.5, b = (Y - 1) * 2 + PAD - 0.5, i = a | 0, j = b | 0, f = a - i, g = b - j, e = 1 - f, h = 1 - g;
  const x0 = (e * e * e) / 6, x3 = (f * f * f) / 6, x1 = (4 - 6 * f * f + 3 * f * f * f) / 6, x2 = 1 - x0 - x1 - x3, y0 = (h * h * h) / 6, y3 = (g * g * g) / 6, y1 = (4 - 6 * g * g + 3 * g * g * g) / 6, y2 = 1 - y0 - y1 - y3;
  const o = (i - 1 + (j - 1) * W) * 3, R = W * 3; line(map, o, x0, x1, x2, x3, y0 * p, y0 * q, y0 * s); line(map, o + R, x0, x1, x2, x3, y1 * p, y1 * q, y1 * s); line(map, o + R * 2, x0, x1, x2, x3, y2 * p, y2 * q, y2 * s); line(map, o + R * 3, x0, x1, x2, x3, y3 * p, y3 * q, y3 * s);
}
function flow(t, dt, f) {
  const { w } = t, gx = (PULL * f.x * w.nx) / one, gy = (PULL * f.y * w.ny) / th, busy = w.n !== t.want;
  // 水停了、手機也沒動：不用算，省電。看整體不看最快的一顆：歪著拿時水面總有幾顆在微微滾，等它們全停會等不到
  if (busy || Math.abs(f.x - t.held[0]) + Math.abs(f.y - t.held[1]) > 0.02) { t.still = t.idle = 0; t.held = [f.x, f.y]; } else { t.idle += dt; t.still = w.pace < CALM || t.idle > LONG ? t.still + dt : 0; }
  if (t.still < REST) {
    const times = Math.min(5, Math.max(1, Math.ceil(dt * 60 - 0.3), Math.ceil((w.top * dt) / 2.5))), h = dt / times; // 動得越快切得越細
    for (let k = 0; k < times; k++) {
      t.owe += t.rate * h;
      if (w.n < t.want) for (; t.owe >= 1 && w.n < t.want; t.owe--) w.add(1 + w.nx / 2 + (Math.random() - 0.5) * 2, 1.2 + Math.random() * 0.5, (Math.random() - 0.5) * 4, 45); // 從瓶口倒進來
      else if (w.n > t.want) for (; t.owe >= 1 && w.n > t.want; t.owe--) w.drop(w.lowest(f)); // 從最低的地方流掉
      else t.owe = 0;
      w.tint(t.cap ? Math.max(0, w.n - t.goal) : 0, f); w.step(h, gx, gy); w.rise(h, gx, gy);
    }
  }
  w.foam(dt, gx, gy, (PULL * w.ny) / th);
}

// ---------- 畫 ----------
export function drawTanks(dt) {
  if (!under.isConnected || !tw) return;
  clock += dt; const f = feel(), k = 1 - Math.exp(-dt * 9), x = up[0] + (f.ux - up[0]) * k, y = up[1] + (f.uy - up[1]) * k, l = Math.hypot(x, y) || 1; up = [x / l, y / l];
  const s = under.width / tw; ctx.setTransform(s, 0, 0, s, 0, 0); ctx.clearRect(0, 0, tw, th);
  tanks.forEach((t, i) => { t.end += (t.endTo - t.end) * Math.min(1, dt * 5); base(t, i * (one + GAP)); if (gl && dt) flow(t, dt, f); });
  if (gl) water();
}
function base(t, x0) {
  ctx.save(); ctx.beginPath(); ctx.roundRect(x0, 0, one, th, ROUND); ctx.clip(); ctx.fillStyle = "rgba(2,16,17,.5)"; ctx.fillRect(x0, 0, one, th);
  ctx.translate(x0 + one / 2, th / 2); ctx.rotate(Math.atan2(up[0], -up[1])); // 轉到「上」朝上，水面就是一條橫線
  const far = one + th, at = v => -cut(v, up[0], up[1], one, th), line = (y, c, w, dash) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.lineDashOffset = -clock * 5; ctx.beginPath(); ctx.moveTo(-far, y); ctx.lineTo(far, y); ctx.stroke(); };
  if (t.end > t.v + 0.01) { const y = at(t.end); ctx.fillStyle = rgba(t.c, 0.2); ctx.fillRect(-far, y, far * 2, far); line(y, rgba(t.c, 0.95), 1.5, [4, 4]); }
  if (!gl && t.v > 0) {
    const y = at(t.v), f = ctx.createLinearGradient(0, y, 0, th / 2); f.addColorStop(0, rgba(t.c, 0.95)); f.addColorStop(1, rgba(t.c, 0.42)); ctx.fillStyle = f; ctx.fillRect(-far, y, far * 2, far);
    if (t.cap && t.v > GOAL + 0.012) { ctx.fillStyle = rgba(CORAL, 0.8); ctx.fillRect(-far, y, far * 2, at(GOAL) - y); }
    line(y, "rgba(236,255,248,.75)", 1.5, []);
  }
  ctx.restore();
}
function water() {
  const { g, body, dots, quad, map, buf } = gl, k = over.width / tw, ranges = []; let n = 0; const most = tanks.reduce((a, t) => a + t.w.bn, 0) * 4; if (gl.pts.length < most) gl.pts = new Float32Array(most + 400);
  const P = gl.pts, unit = one / tanks[0].w.nx;
  g.viewport(0, 0, over.width, over.height); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT);
  const common = (o, i, t) => { const { u } = o; g.uniform2f(u.size, one, th); g.uniform1f(u.px, 1 / k); g.uniform2f(u.up, up[0], up[1]); g.uniform3f(u.hue, ...t.c.map(v => v / 255)); g.uniform3f(u.coral, ...CORAL.map(v => v / 255)); g.viewport(Math.round(i * (one + GAP) * k), 0, Math.round(one * k), over.height); };
  g.useProgram(body.p); g.bindBuffer(g.ARRAY_BUFFER, quad); const at = body.at("p"); g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 2, g.FLOAT, false, 0, 0);
  tanks.forEach((t, i) => {
    const { w, W, H, map: m, full, pix } = t, from = n; m.fill(0);
    for (let p = 0; p < w.n; p++) { const lone = Math.min(1, Math.max(0, (0.6 - w.den[p]) * 3)), a = 1 + lone * (0.3 + ((p * 0.618) % 1)); spot(t, w.x[p], w.y[p], a, w.dye[p] ? a : 0, w.milk[p]); } // 飛在空中的加重一點，才看得到水珠
    for (let b = 0; b < w.bn; b++) { const e = w.b[b], o = n++ * 4; blot(t, e.x, e.y, 0, 0, 8 * e.r * e.r); P[o] = (e.x - 1) * unit; P[o + 1] = (e.y - 1) * unit; P[o + 2] = e.r * unit * Math.min(1, e.life * 6); P[o + 3] = Math.max(0, Math.min(1, (e.wet - 0.45) * 2)); }
    ranges.push([from, n - from]); if (t.still < REST) w.even(m, full, W, PAD);
    for (let i = 0, o = 0, s = 0; i < W * H; i++, o += 4, s += 3) { const z = full[i] * FULL; pix[o] = Math.min(255, m[s] * z); pix[o + 1] = Math.min(255, m[s + 1] * z); pix[o + 2] = Math.min(255, m[s + 2] * z); }
    g.bindTexture(g.TEXTURE_2D, map[i]); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, pix);
    common(body, i, t); g.uniform2f(body.u.grid, W, H); g.uniform1f(body.u.rest, cut(t.v, up[0], up[1], one, th)); g.uniform1f(body.u.t, clock + i * 2); g.drawArrays(g.TRIANGLES, 0, 3);
  });
  if (!n) return;
  g.useProgram(dots.p); g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, P.subarray(0, n * 4), g.DYNAMIC_DRAW); g.uniform1f(dots.u.dpr, k);
  const a = dots.at("p"); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 4, g.FLOAT, false, 0, 0);
  tanks.forEach((t, i) => { if (ranges[i][1]) { common(dots, i, t); g.drawArrays(g.POINTS, ...ranges[i]); } });
}
