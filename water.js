// 水槽裡的水：FLIP／APIC 流體模擬。水是一堆小水粒，每一步把速度放到格子上、解出壓力（水壓不扁），再放回水粒。
// 另外解一次密度，把擠在一起的水粒推開、散開的收回來，怎麼搖水量都不變（Kugelstadt 等 2019，Implicit Density Projection）。
// 撞擊的地方捲進空氣，變成泡泡往上浮、在水面疊成泡沫再慢慢破掉（Ihmsen 等 2012 的做法簡化）。
// 只算數字、不碰畫面，測試直接在 node 跑。長度單位是「格」，格子從 1 開始（0 是瓶壁），y 向下。
export const PER = 4, CALM = 2.5; // 每格幾顆水粒；整體速度低於多少算停了（格／秒）
const EDGE = 0.03, MAXB = 220, TIMES = 24, RUB = 8, THIN = 25; // 離瓶壁最近多少、最多幾顆泡泡、壓力解幾次、瓶壁多黏、薄薄一層水時多黏

export class Water {
  constructor(nx, ny, r) { // 幾格寬、幾格高、圓角半徑幾格
    const S = nx + 3, m = S * (ny + 3), max = nx * ny * PER + 8, f = k => new Float64Array(k);
    Object.assign(this, { nx, ny, r, S, max, n: 0, bn: 0, fizz: 0, top: 0, pace: 0, cling: 1 }); // top：最快的一顆多快；pace：整體多快
    for (const k of ["x", "y", "vx", "vy", "ax", "ay", "bx", "by"]) this[k] = f(max); // 位置、速度、速度在水粒附近的變化
    this.den = f(max); // 水粒周圍有多滿：1＝在水裡，接近 0＝飛在空中的水珠
    this.dye = new Uint8Array(max); this.milk = f(max); // 1＝超過目標的那部分；搖進多少空氣（0–1，越多越白濁）
    this.link = new Int16Array(max);
    for (const k of ["u", "v", "wu", "wv", "uo", "vo", "fu", "fv", "du", "dv", "q", "psi", "rho", "mash", "rest", "rhs", "err", "inv", "low"]) this[k] = f(m);
    this.head = new Int16Array(m); this.next = new Int16Array(MAXB); this.kind = new Uint8Array(m); this.wall = new Uint8Array(m).fill(2); this.list = new Int32Array(m); // 0 空氣、1 水、2 瓶壁
    this.b = Array.from({ length: MAXB }, () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 0, life: 0, wet: 1, near: 0 }));
    for (let j = 1; j <= ny; j++) for (let i = 1; i <= nx; i++) { const c = i + j * S; this.wall[c] = 0; this.low[c] = i === 1 || i === nx || j === 1 || j === ny ? 0 : -1e9; }
    // 裝滿時每格該有多少水粒：圓角旁邊的格子比較少
    for (let j = 0; j < ny * 6; j++) for (let i = 0; i < nx * 6; i++) { const X = 1 + (i + 0.5) / 6, Y = 1 + (j + 0.5) / 6; if (this.inside(X, Y)) this.splat(this.rest, X, Y, PER / 36); }
  }
  inside(X, Y) { const { nx, ny, r } = this, dx = Math.max(1 + r - X, X - nx - 1 + r, 0), dy = Math.max(1 + r - Y, Y - ny - 1 + r, 0); return !(dx && dy) || dx * dx + dy * dy < r * r; }
  splat(to, X, Y, k) {
    const { nx, ny, S } = this, gx = Math.min(nx, Math.max(1, X - 0.5)), gy = Math.min(ny, Math.max(1, Y - 0.5)), i = gx | 0, j = gy | 0, fx = gx - i, fy = gy - j, c = i + j * S;
    to[c] += (1 - fx) * (1 - fy) * k; to[c + 1] += fx * (1 - fy) * k; to[c + S] += (1 - fx) * fy * k; to[c + S + 1] += fx * fy * k;
  }
  // 水位 v（0–1）要幾顆水粒：從瓶底一排一排加，圓角的地方比較窄
  count(v) {
    const { nx, ny, r } = this, h = Math.min(1, Math.max(0, v)) * ny; let area = 0;
    for (let k = 0; k < 200; k++) { const y = ((k + 0.5) / 200) * h, d = Math.max(0, r - y, r - (ny - y)); area += (nx - 2 * (r - Math.sqrt(Math.max(0, r * r - d * d)))) * (h / 200); }
    return v > 0 ? Math.max(3, Math.min(this.max, Math.round(area * PER))) : 0;
  }
  add(X, Y, vx = 0, vy = 0, dye = 0) {
    if (this.n >= this.max) return; const p = this.n++;
    this.x[p] = X; this.y[p] = Y; this.vx[p] = vx; this.vy[p] = vy; this.ax[p] = this.ay[p] = this.bx[p] = this.by[p] = this.milk[p] = 0; this.den[p] = 1; this.dye[p] = dye; this.keep(p);
  }
  drop(p) { const q = --this.n; for (const k of ["x", "y", "vx", "vy", "ax", "ay", "bx", "by", "dye", "milk"]) this[k][p] = this[k][q]; }
  // 沿著 f 這個「下」的方向，最低的是哪一顆（放水從那裡流掉）
  lowest(f) { const { n, x, y, nx, ny } = this, cx = 1 + nx / 2, cy = 1 + ny / 2; let best = 0, z = -1e9; for (let p = 0; p < n; p++) { const dx = x[p] - cx, dy = y[p] - cy, s = dx * f.x + dy * f.y - 0.6 * Math.abs(dx * f.y - dy * f.x); if (s > z) { z = s; best = p; } } return best; }
  // 讓最上面的 k 顆是「超過」的顏色
  tint(k, f) {
    const { n, x, y, dye } = this; let have = 0; for (let p = 0; p < n; p++) have += dye[p];
    for (; have !== k; have += have < k ? 1 : -1) { const add = have < k; let best = -1, z = 1e9; for (let p = 0; p < n; p++) if (!dye[p] === add) { const s = (x[p] * f.x + y[p] * f.y) * (add ? 1 : -1); if (s < z) { z = s; best = p; } } if (best < 0) return; dye[best] = add ? 1 : 0; }
  }
  fill(n) { // 直接裝到靜止的樣子
    this.n = 0; this.q.fill(0);
    for (let j = 0; this.n < n && j < this.ny * 2; j++) for (let i = 0; this.n < n && i < this.nx * 2; i++) { const X = 1.25 + i / 2, Y = this.ny + 0.75 - j / 2; if (this.inside(X, Y)) this.add(X, Y); }
  }
  keep(p) { // 不穿出瓶子
    const { nx, ny, r, x, y, vx, vy } = this, lx = 1 + EDGE, hx = nx + 1 - EDGE, hy = ny + 1 - EDGE;
    if (x[p] < lx || x[p] > hx || y[p] < lx || y[p] > hy) this.rub(p);
    if (x[p] < lx) { x[p] = lx; if (vx[p] < 0) vx[p] = 0; } else if (x[p] > hx) { x[p] = hx; if (vx[p] > 0) vx[p] = 0; }
    if (y[p] < lx) { y[p] = lx; if (vy[p] < 0) vy[p] = 0; } else if (y[p] > hy) { y[p] = hy; if (vy[p] > 0) vy[p] = 0; }
    const cx = x[p] < 1 + r ? 1 + r : x[p] > nx + 1 - r ? nx + 1 - r : 0, cy = y[p] < 1 + r ? 1 + r : y[p] > ny + 1 - r ? ny + 1 - r : 0;
    if (!cx || !cy) return;
    const dx = x[p] - cx, dy = y[p] - cy, d = Math.hypot(dx, dy); if (d <= r - EDGE) return;
    this.rub(p); const a = dx / d, b = dy / d, out = vx[p] * a + vy[p] * b; x[p] = cx + a * (r - EDGE); y[p] = cy + b * (r - EDGE);
    if (out > 0) { vx[p] -= out * a; vy[p] -= out * b; }
  }
  // 貼著瓶壁：被玻璃拖慢，周圍速度的變化也歸零（不歸零的話，孤零零的水滴會把重力越積越大，像爆米花一樣彈起來）
  rub(p) { const { vx, vy, ax, ay, bx, by, cling } = this; vx[p] *= cling; vy[p] *= cling; ax[p] = ay[p] = bx[p] = by[p] = 0; }
  // 逐格鬆弛解壓力；q 留著當下一步的起點，所以不用算很多次
  relax(q, rhs, times, low) {
    const { list, inv, S, m } = this;
    for (let t = 0; t < times; t++) for (let k = 0; k < m; k++) { const c = list[k], s = q[c] + 1.8 * ((q[c - 1] + q[c + 1] + q[c - S] + q[c + S] + rhs[c]) * inv[c] - q[c]); q[c] = low && s < low[c] ? low[c] : s; }
  }
  lean(f, ok, k, r) { const { S } = this, s = Math.min(1, Math.max(0, (r / PER - 0.12) / 0.2)); if (!s) return; let sum = 0, m = 0; for (const o of [k - 1, k + 1, k - S, k + S]) if (ok[o]) { sum += f[o]; m++; } if (m) f[k] += (sum / m - f[k]) * s; }
  // 走一小步：dt 秒，gx、gy 是這一刻水感受到的力（重力加上手機甩動，格／秒²）；flip 越接近 1 水花越活；drag 是瓶壁的摩擦
  step(dt, gx, gy, flip = 0.6, drag = 1) {
    const { nx, ny, r, S, n, x, y, vx, vy, ax, ay, bx, by, den, milk, u, v, wu, wv, uo, vo, fu, fv, du, dv, q, psi, rho, mash, rest, rhs, err, inv, kind, list } = this;
    for (const k of [u, v, wu, wv, rho, mash, fu, fv, du, dv]) k.fill(0);
    kind.set(this.wall); this.cling = Math.exp(-RUB * dt);
    // 1. 水粒 → 格子：速度與密度
    for (let p = 0; p < n; p++) {
      const X = x[p], Y = y[p], I = X | 0, J = Y | 0, sx = X < 1.5 ? 1 : X > nx + 0.5 ? nx : X - 0.5, sy = Y < 1.5 ? 1 : Y > ny + 0.5 ? ny : Y - 0.5, i = sx | 0, j = sy | 0, fx = X - I, fy = Y - J, gx_ = sx - i, gy_ = sy - j;
      let k = I + j * S, a = (1 - fx) * (1 - gy_), b = fx * (1 - gy_), c = (1 - fx) * gy_, d = fx * gy_, s = vx[p] + ax[p] * (I - X) + ay[p] * (j + 0.5 - Y);
      u[k] += a * s; wu[k] += a; u[k + 1] += b * (s + ax[p]); wu[k + 1] += b; u[k + S] += c * (s + ay[p]); wu[k + S] += c; u[k + S + 1] += d * (s + ax[p] + ay[p]); wu[k + S + 1] += d;
      k = i + J * S; a = (1 - gx_) * (1 - fy); b = gx_ * (1 - fy); c = (1 - gx_) * fy; d = gx_ * fy; s = vy[p] + bx[p] * (i + 0.5 - X) + by[p] * (J - Y);
      v[k] += a * s; wv[k] += a; v[k + 1] += b * (s + bx[p]); wv[k + 1] += b; v[k + S] += c * (s + by[p]); wv[k + S] += c; v[k + S + 1] += d * (s + bx[p] + by[p]); wv[k + S + 1] += d;
      k = i + j * S; rho[k] += (1 - gx_) * (1 - gy_); rho[k + 1] += gx_ * (1 - gy_); rho[k + S] += (1 - gx_) * gy_; rho[k + S + 1] += gx_ * gy_;
    }
    // 2. 加上重力與甩動；瓶壁上的速度是 0
    for (let j = 1; j <= ny + 1; j++) for (let i = 1; i <= nx + 1; i++) {
      const k = i + j * S;
      if (wu[k] > 0 && i > 1 && i <= nx) { uo[k] = u[k] / wu[k]; u[k] = uo[k] + dt * gx; } else u[k] = uo[k] = 0;
      if (wv[k] > 0 && j > 1 && j <= ny) { vo[k] = v[k] / wv[k]; v[k] = vo[k] + dt * gy; } else v[k] = vo[k] = 0;
    }
    // 3. 半滿以上算有水。水面不一定剛好在格線上，用密度反推它在哪，斜的水面才會平順；散在空中的水珠不受壓力，自己飛
    for (let j = 1; j <= ny; j++) for (let i = 1; i <= nx; i++) { const c = i + j * S; if (rho[c] > 0.5 * rest[c]) kind[c] = 1; }
    const phi = c => { const f = Math.min(1, rho[c] / rest[c]); return f > 0.5 ? Math.sqrt(2 - 2 * f) - 1 : 1 - Math.sqrt(2 * f); };
    const open = (c, o) => { if (kind[o]) return kind[o] & 1; const a = Math.min(-0.05, phi(c)), b = phi(o); return b <= 0 ? 1 : Math.min(8, (a - b) / a); };
    let m = 0, hit = 0;
    for (let j = 1; j <= ny; j++) for (let i = 1; i <= nx; i++) {
      const c = i + j * S; if (kind[c] !== 1) { q[c] = psi[c] = 0; continue; }
      const d = (fu[c] = open(c, c - 1)) + (fu[c + 1] = open(c, c + 1)) + (fv[c] = open(c, c - S)) + (fv[c + S] = open(c, c + S));
      const air = kind[c - 1] === 0 || kind[c + 1] === 0 || kind[c - S] === 0 || kind[c + S] === 0;
      list[m++] = c; inv[c] = d ? 1 / d : 0; rhs[c] = -(u[c + 1] - u[c] + v[c + S] - v[c]);
      let e = rho[c] / rest[c] - 1; if (air && e < 0) e = 0; // 水面那層本來就沒裝滿
      err[c] = Math.max(-0.4, Math.min(0.4, e)); psi[c] = 0;
      if (air && rhs[c] > 16) { hit += rhs[c] - 16; mash[c] = (rhs[c] - 16) * 0.002; if (Math.random() < (rhs[c] - 16) * 0.003) this.bubble(i + Math.random(), j + Math.random()); } // 兩邊的水撞在一起，捲進空氣
    }
    this.m = m; this.relax(q, rhs, TIMES, this.low); this.relax(psi, err, TIMES >> 1);
    for (let j = 1; j <= ny + 1; j++) for (let i = 1; i <= nx + 1; i++) {
      const k = i + j * S;
      if (fu[k]) { u[k] -= fu[k] * (q[k] - q[k - 1]); du[k] = -fu[k] * (psi[k] - psi[k - 1]); }
      if (fv[k]) { v[k] -= fv[k] * (q[k] - q[k - S]); dv[k] = -fv[k] * (psi[k] - psi[k - S]); }
    }
    // 水面那層只有半滿的格子沒有壓力撐著，讓它跟著旁邊的水走；真的飛在空中的才自己落下
    for (let j = 1; j <= ny; j++) for (let i = 1; i <= nx; i++) {
      const k = i + j * S; if (kind[k]) continue;
      if (i > 1 && !fu[k] && wu[k] > 0) this.lean(u, fu, k, Math.max(rho[k], rho[k - 1]));
      if (j > 1 && !fv[k] && wv[k] > 0) this.lean(v, fv, k, Math.max(rho[k], rho[k - S]));
    }
    // 4. 格子 → 水粒，再往前走
    // 只有薄薄一層時被玻璃黏住，不然幾克的水會在瓶角一直晃（水太少，壓力忽有忽無）；兩三層以上就沒影響
    const slow = Math.exp(-(drag + THIN * Math.exp(-n / (nx * PER))) * dt), clear = Math.exp(-dt / 1.6), pop = Math.exp(-dt / 0.4); let top = 0, sum = 0;
    for (let p = 0; p < n; p++) {
      const X = x[p], Y = y[p], I = X | 0, J = Y | 0, sx = X < 1.5 ? 1 : X > nx + 0.5 ? nx : X - 0.5, sy = Y < 1.5 ? 1 : Y > ny + 0.5 ? ny : Y - 0.5, i = sx | 0, j = sy | 0, fx = X - I, fy = Y - J, gx_ = sx - i, gy_ = sy - j;
      let k = I + j * S, a = (1 - fx) * (1 - gy_), b = fx * (1 - gy_), c = (1 - fx) * gy_, d = fx * gy_;
      const U = a * u[k] + b * u[k + 1] + c * u[k + S] + d * u[k + S + 1], U0 = a * uo[k] + b * uo[k + 1] + c * uo[k + S] + d * uo[k + S + 1], mx = a * du[k] + b * du[k + 1] + c * du[k + S] + d * du[k + S + 1];
      ax[p] = (u[k + 1] - u[k]) * (1 - gy_) + (u[k + S + 1] - u[k + S]) * gy_; ay[p] = Y === sy + 0.5 ? (u[k + S] - u[k]) * (1 - fx) + (u[k + S + 1] - u[k + 1]) * fx : 0; // 貼著瓶壁那半格外面沒有水，不算變化
      k = i + J * S; a = (1 - gx_) * (1 - fy); b = gx_ * (1 - fy); c = (1 - gx_) * fy; d = gx_ * fy;
      const V = a * v[k] + b * v[k + 1] + c * v[k + S] + d * v[k + S + 1], V0 = a * vo[k] + b * vo[k + 1] + c * vo[k + S] + d * vo[k + S + 1], my = a * dv[k] + b * dv[k + 1] + c * dv[k + S] + d * dv[k + S + 1];
      bx[p] = X === sx + 0.5 ? (v[k + 1] - v[k]) * (1 - fy) + (v[k + S + 1] - v[k + S]) * fy : 0; by[p] = (v[k + S] - v[k]) * (1 - gx_) + (v[k + S + 1] - v[k + 1]) * gx_;
      vx[p] = (U + flip * (vx[p] - U0)) * slow; vy[p] = (V + flip * (vy[p] - V0)) * slow;
      k = i + j * S; a = (1 - gx_) * (1 - gy_); b = gx_ * (1 - gy_); c = (1 - gx_) * gy_; d = gx_ * gy_; den[p] = (rho[k] * a + rho[k + 1] * b + rho[k + S] * c + rho[k + S + 1] * d) / PER;
      milk[p] = Math.min(1, milk[p] * (den[p] < 0.75 ? pop : clear) + mash[I + J * S]);
      x[p] = X + dt * (U + 0.5 * dt * (ax[p] * U + ay[p] * V)) + 0.6 * mx; y[p] = Y + dt * (V + 0.5 * dt * (bx[p] * U + by[p] * V)) + 0.6 * my;
      if (x[p] < 1 + r || x[p] > nx + 1 - r || y[p] < 1 + r || y[p] > ny + 1 - r) this.keep(p);
      const e = (x[p] - X) ** 2 + (y[p] - Y) ** 2; sum += e; if (e > top) top = e; // 實際走了多遠；貼在瓶底的水滴雖然一直受重力，但沒有動
    }
    if (dt) { this.top = Math.sqrt(top) / dt; this.pace = n ? Math.sqrt(sum / n) / dt : 0; } this.fizz = Math.min(1, this.fizz + hit * 6e-5);
  }
  // 輕的往上跑：超過目標的那層、搖進去的空氣，都跟上面附近的水粒對調（只換顏色，不動水流），搖散了會自己分開、攤平
  rise(dt, gx, gy) {
    const { nx, ny, n, x, y, S, dye, milk, head, link } = this, f = Math.hypot(gx, gy) || 1, ux = -gx / f, uy = -gy / f; head.fill(-1);
    for (let p = 0; p < n; p++) { const c = (x[p] | 0) + (y[p] | 0) * S; link[p] = head[c]; head[c] = p; }
    for (let p = 0; p < n; p++) {
      if ((!dye[p] && milk[p] < 0.03) || Math.random() > 24 * dt) continue; const h = x[p] * ux + y[p] * uy, s = (Math.random() - 0.5) * 6, X = (x[p] + ux * 0.6 - uy * s) | 0, Y = (y[p] + uy * 0.6 + ux * s) | 0;
      if (X < 1 || X > nx || Y < 1 || Y > ny) continue;
      for (let o = head[X + Y * S]; o >= 0; o = link[o]) {
        if (x[o] * ux + y[o] * uy <= h) continue;
        if (dye[p] > dye[o]) { dye[p] = 0; dye[o] = 1; } if (milk[p] > milk[o]) { const m = milk[p]; milk[p] = milk[o]; milk[o] = m; } break;
      }
    }
  }
  at(f, X, Y) { const { nx, ny, S } = this, gx = Math.min(nx, Math.max(1, X)), gy = Math.min(ny, Math.max(1, Y)), i = gx | 0, j = gy | 0, a = gx - i, b = gy - j, c = i + j * S; return (f[c] * (1 - a) + f[c + 1] * a) * (1 - b) + (f[c + S] * (1 - a) + f[c + S + 1] * a) * b; }
  // 泡泡：在水裡跟著水流往上浮，到水面疊成泡沫，過一下就破；搖過的水像汽水，停下來還會繼續冒一陣子
  foam(dt, gx, gy, g) { // g 是一倍重力有多大（格／秒²）
    const { b, n, x, y } = this, f = Math.hypot(gx, gy) || 1, ux = -gx / f, uy = -gy / f, lift = Math.min(1.6, f / g), k = 1 - Math.exp(-14 * dt), air = Math.exp(-7 * dt);
    for (let t = (this.fizz * 110 + 0.5) * dt; n > 60 && t > Math.random(); t--) { const p = (Math.random() * n) | 0; if (this.den[p] > 0.9) this.bubble(x[p], y[p], 0.08 + Math.random() * 0.12); }
    this.fizz *= Math.exp(-dt / 1.6);
    for (let i = 0; i < this.bn; i++) {
      const o = b[i], s = Math.min(1, this.at(this.rho, o.x - 0.5, o.y - 0.5) / PER); o.wet = s;
      if (s > 0.5) {
        const up = (7 + 45 * o.r) * lift; o.r = Math.min(0.5, o.r + 0.05 * dt);
        o.vx += (this.at(this.u, o.x, o.y - 0.5) + ux * up - o.vx) * k; o.vy += (this.at(this.v, o.x - 0.5, o.y) + uy * up - o.vy) * k;
      } else { o.vx = (o.vx + gx * 0.2 * dt) * air; o.vy = (o.vy + gy * 0.2 * dt) * air; }
      o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt * (s > 0.85 ? 0.15 : s < 0.3 && o.near < 3 ? 5 : 1); o.near = 0; // 飛在空中、沒跟別的疊在一起的很快就破
      if (o.life <= 0) { b[i--] = b[--this.bn]; b[this.bn] = o; }
    }
    const { S, head, next } = this, w = o => (o.x | 0) + (o.y | 0) * S; head.fill(-1);
    for (let i = 0; i < this.bn; i++) { // 泡泡互相推開，才會一層一層疊起來；只比對隔壁格的
      const o = b[i], c = w(o);
      for (let r = c - S; r <= c + S; r += S) for (let h = r - 1; h <= r + 1; h++) for (let j = head[h]; j >= 0; j = next[j]) {
        const e = b[j], dx = e.x - o.x, dy = e.y - o.y, l = (o.r + e.r) * 0.92, d2 = dx * dx + dy * dy; if (d2 >= l * l || !d2) continue;
        const d = Math.sqrt(d2), z = ((l - d) / d) * 0.4; o.x -= dx * z; o.y -= dy * z; e.x += dx * z; e.y += dy * z; o.near++; e.near++;
      }
      next[i] = head[c]; head[c] = i;
    }
    for (let i = 0; i < this.bn; i++) this.hold(b[i]);
  }
  hold(o) {
    const { nx, ny, r } = this, e = o.r * 0.8; o.x = Math.min(nx + 1 - e, Math.max(1 + e, o.x)); o.y = Math.min(ny + 1 - e, Math.max(1 + e, o.y));
    const cx = Math.min(nx + 1 - r, Math.max(1 + r, o.x)), cy = Math.min(ny + 1 - r, Math.max(1 + r, o.y)), d = Math.hypot(o.x - cx, o.y - cy); if (d > r - e) { o.x = cx + ((o.x - cx) / d) * (r - e); o.y = cy + ((o.y - cy) / d) * (r - e); }
  }
  // 把擠在一起的水粒往稀疏的地方挪一點，水裡才不會留小洞。map 是畫面用的細格密度（一格兩點），k 換成「滿＝1」
  even(map, k, W, pad) {
    const { n, x, y, den } = this;
    for (let p = 0; p < n; p++) {
      if (den[p] < 0.8) continue; const a = (x[p] - 1) * 2 + pad - 0.5, b = (y[p] - 1) * 2 + pad - 0.5, i = a | 0, j = b | 0, f = a - i, g = b - j, c = i + j * W, h = (m, z) => map[m * 3] * k[m] * z;
      const l = h(c, 1 - g) + h(c + W, g), r = h(c + 1, 1 - g) + h(c + W + 1, g), t = h(c, 1 - f) + h(c + 1, f), d = h(c + W, 1 - f) + h(c + W + 1, f), z = Math.min(0.09, 0.05 * (den[p] - 0.8) * 5);
      x[p] -= Math.max(-0.05, Math.min(0.05, (r - l) * z)); y[p] -= Math.max(-0.05, Math.min(0.05, (d - t) * z)); this.keep(p);
    }
  }
  bubble(X, Y, r = 0.13 + Math.random() ** 3 * 0.36) { // 半徑單位也是格
    if (this.bn >= MAXB || !this.inside(X, Y)) return;
    Object.assign(this.b[this.bn++], { x: X, y: Y, vx: 0, vy: 0, r, near: 3, life: 1.4 + Math.random() * 3.2, wet: 1 });
  }
}
