// 手機傾斜：讀動作感測，算出水面該歪幾度。角度只在裝置上算，不存也不傳。
// iPhone 一定要使用者點一下才准問；答案只記到 App 完全關掉為止，所以先悄悄試，試不到才請他點。
const RAD = Math.PI / 180, MAX = 60 * RAD, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// beta、gamma 是瀏覽器給的角度，turn 是畫面轉了幾度（橫著拿）。回傳弧度，正數＝右邊比較低、水往右堆。
// 用「哪邊是上」的方向算，不直接用 gamma：手機豎直時 gamma 會亂跳，方向不會。
export function lean(beta, gamma, turn = 0) {
  const b = beta * RAD, c = gamma * RAD, t = turn * RAD, ux = -Math.cos(b) * Math.sin(c), uy = Math.sin(b);
  const x = ux * Math.cos(t) - uy * Math.sin(t), y = ux * Math.sin(t) + uy * Math.cos(t);
  const k = clamp((Math.hypot(x, y) - 0.12) / 0.25, 0, 1); // 平放在桌上時分不出左右，慢慢回正
  return clamp(Math.atan2(-x, y), -MAX, MAX) * k * k * (3 - 2 * k);
}
// 水面歪掉時，中線的水要多高，水量才跟沒歪時一樣（v 是 0–1 的水量，s 是斜率，w、h 是水槽寬高）
export function level(v, s, w, h) {
  const span = Math.abs(s) * w, want = clamp(v, 0, 1) * h;
  if (span < 0.5) return want;
  const area = u => (u <= 0 ? 0 : u < h ? (u * u) / 2 : h * h / 2 + h * (u - h)); // 從底累加到 u
  let lo = -span / 2, hi = h + span / 2;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; (area(m + span / 2) - area(m - span / 2)) / span < want ? (lo = m) : (hi = m); }
  return (lo + hi) / 2;
}

// state：none 這台沒有或不需要、ask 要點一下、on 開著、no 被拒絕
export const tilt = { state: "none", to: 0 };
function read(e) {
  if (e.beta == null || e.gamma == null) return; // 電腦沒有感測器
  tilt.to = lean(e.beta, e.gamma, window.orientation ?? screen.orientation?.angle ?? 0);
}
export async function askTilt() {
  const D = window.DeviceOrientationEvent;
  if (!D || !navigator.maxTouchPoints || matchMedia("(prefers-reduced-motion: reduce)").matches) return tilt.state;
  if (D.requestPermission) { // iPhone 有，新版 Chrome 也有
    const r = await D.requestPermission().catch(() => "prompt"); // 沒點就問會被擋，當作還沒問
    if (r !== "granted") return (tilt.state = r === "denied" ? "no" : "ask");
  }
  addEventListener("deviceorientation", read);
  return (tilt.state = "on");
}
