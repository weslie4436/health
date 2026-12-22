// 手機動作：哪邊是下、這一刻被甩得多大力。只在裝置上算，不存也不傳。
// iPhone 一定要使用者點一下才准問；答案只記到 App 完全關掉為止，所以先悄悄試，試不到才請他點。
const RAD = Math.PI / 180, ONE = 9.80665, SHAKE = 1.6, clamp = (v, a, b) => Math.max(a, Math.min(b, v)); // SHAKE：甩動放大幾倍。瓶子畫得小，照實放水只會晃一點點

// 感測器的角度 → 「上」在手機的哪個方向（x 右、y 頂端、z 朝臉）。不直接用 gamma：手機豎直時它會亂跳，方向不會
export function upward(beta, gamma) { const b = beta * RAD, c = gamma * RAD; return [-Math.cos(b) * Math.sin(c), Math.sin(b), Math.cos(b) * Math.cos(c)]; }
const face = (x, y, turn) => { const c = Math.cos(turn * RAD), s = Math.sin(turn * RAD); return [x * c - y * s, -(x * s + y * c)]; }; // 換成畫面方向（y 向下）；turn 是畫面轉了幾度
// 水感受到的力（單位：幾倍重力）和水面朝哪邊。acc 是加速度感測器的讀數，沒有就只算重力；sign 是這支手機的正負號
export function pull(up, acc, sign, turn = 0) {
  const s = clamp((Math.hypot(up[0], up[1]) - 0.12) / 0.25, 0, 1), k = s * s * (3 - 2 * s); // 平放在桌上分不出上下，慢慢當成直立；水和虛線用同一個方向，才會平行
  const [gx, gy] = face(-up[0] * k, -up[1] * k, turn), [ax, ay] = acc ? face((sign * acc[0]) / ONE + up[0], (sign * acc[1]) / ONE + up[1], turn) : [0, 0];
  const x = gx + ax * SHAKE, y = gy + 1 - k + ay * SHAKE, m = Math.max(1, Math.hypot(x, y) / 7), ux = -gx, uy = -gy - 1 + k, l = Math.hypot(ux, uy) || 1;
  return { x: x / m, y: y / m, ux: ux / l, uy: uy / l };
}
// 瓶子裡裝 v（0–1）滿時，水面離瓶子中心多高（沿著 ux、uy 這個「上」的方向，瓶子 w×h）
export function cut(v, ux, uy, w, h) {
  const p = Math.abs(ux) * w, q = Math.abs(uy) * h, a = Math.min(p, q), b = Math.max(p, q), e = a / (2 * b); v = clamp(v, 0, 1);
  return (v < e ? Math.sqrt(2 * a * b * v) : v <= 1 - e ? v * b + a / 2 : a + b - Math.sqrt(2 * a * b * (1 - v))) - (a + b) / 2;
}

// 感測器跟螢幕各走各的：兩格之間來了好幾筆就取平均，一筆都沒來就沿用上一筆（當成沒在動的話，力道忽有忽無，水永遠停不下來）；連續三十格沒有才算斷了
export function reader() {
  let x = 0, y = 0, got = 0, miss = 0, last = null;
  return { add(a, b) { x += a; y += b; got++; }, take() { if (got) { last = [x / got, y / got]; x = y = got = miss = 0; } else if (++miss > 30) last = null; return last; } };
}

// state：none 這台沒有或不需要、ask 要點一下、on 開著、no 被拒絕
export const tilt = { state: "none" };
let up = null, lean = 0, now = { x: 0, y: 1, ux: 0, uy: -1 }; const hand = reader();
const turn = () => window.orientation ?? screen.orientation?.angle ?? 0;
function angle(e) { if (e.beta != null && e.gamma != null) up = upward(e.beta, e.gamma); } // 電腦沒有感測器，給的是空的
function shake(e) {
  const a = e.accelerationIncludingGravity; if (!up || !a || a.x == null) return;
  const d = a.x * up[0] + a.y * up[1] + a.z * up[2]; lean = lean ? lean + (d - lean) * 0.03 : d; // iPhone 的正負號跟規格相反：看平均值跟「上」同不同向就知道
  hand.add(a.x, a.y);
}
export function feel() { if (up) now = pull(up, hand.take(), lean > 0 ? -1 : 1, turn()); return now; } // 每畫一格問一次
export async function askTilt() {
  const D = window.DeviceOrientationEvent;
  if (!D || !navigator.maxTouchPoints || matchMedia("(prefers-reduced-motion: reduce)").matches) return tilt.state;
  if (D.requestPermission) { // iPhone 有，新版 Chrome 也有；角度和加速度共用同一個同意
    const r = await D.requestPermission().catch(() => "prompt"); // 沒點就問會被擋，當作還沒問
    if (r !== "granted") return (tilt.state = r === "denied" ? "no" : "ask");
  }
  addEventListener("deviceorientation", angle); addEventListener("devicemotion", shake);
  return (tilt.state = "on");
}
