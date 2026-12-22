(() => {
  const KEY = "health.v1";
  const FOODS = window.FOODS, T = window.TARGETS;
  const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
  const $ = s => document.querySelector(s);
  const view = $("#view");

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const db = Object.assign({ days: {}, body: [], lifts: {}, custom: {}, liftNames: [], barcodes: {} }, load());
  const save = () => { localStorage.setItem(KEY, JSON.stringify(db)); window.SYNC && SYNC.changed(); };
  Object.assign(byId, db.custom); // 之前從資料庫加過的食物，營養值留一份，不受資料庫更新影響

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = () => iso(new Date());
  let tab = "today", day = todayIso(), tidy = false;
  const dayData = () => (db.days[day] ||= { items: {} });
  const r0 = n => Math.round(n), r1 = n => Math.round(n * 10) / 10;
  const addDays = (d, n) => { const x = new Date(d + "T00:00"); x.setDate(x.getDate() + n); return iso(x); };
  const gap = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
  // 重訓日／休息日只看那天有沒有勾重訓（訓練頁記一組會自動勾）
  const modeOf = d => (db.days[d] && db.days[d].act && db.days[d].act.lift ? "train" : "rest");
  const defOf = f => (f.defBy ? f.defBy[modeOf(day)] : f.def) || 1;
  const mins = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  // 上床時間 → 睡眠時數（中午以後算前一晚，凌晨算當天）
  function sleepH(bed) {
    if (!bed) return null;
    const b = mins(bed), w = mins(T.wake), h = (b >= 720 ? w + 1440 - b : w - b) / 60;
    return h > 0 ? h : null;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function totals() {
    const t = { p: 0, kcal: 0, na: 0, caf: 0 };
    for (const [id, q] of Object.entries(dayData().items)) {
      const f = byId[id]; if (!f) continue;
      t.p += f.p * q; t.kcal += f.kcal * q; t.na += f.na * q; t.caf += (f.caf || 0) * q;
    }
    return t;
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
  const code = c => px(c, 2.6, "bare code");
  // 大數字用手機系統的粗體數字（像 iPhone 鎖定畫面）；代號字母仍用點陣
  const digits = (str, cell, cls = "") => `<span class="digits ${cls}" style="font-size:${Math.round(cell * 11)}px" aria-hidden="true">${str}</span>`;
  // 會跑的大數字：畫面上先放終值，render 之後由 animate() 從上次的值跑到新值
  const count = (key, val, cell, cls = "") => `<span data-count="${key}" data-to="${val}" data-cell="${cell}" data-cls="${cls}">${digits(val, cell, cls)}</span><span class="sr">${val}</span>`;
  const seen = {}; // 上次畫面的數值與亮格數，用來決定哪些格子是「新亮的」
  function bar(c, val, max, unit, rows, limit) {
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
  const pips = (on, total) => `<span class="pips" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span><span class="sr">${on}</span>`;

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
  const sfx = {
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

  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
  }

  // ---------- 今日 ----------
  const pct = (v, max) => Math.min(100, (v / max) * 100);
  function row(f) {
    const q = dayData().items[f.id] || 0;
    const tag = f.src === "est" ? `<span class="est">估</span>` : "";
    const sub = f.caf && !f.p ? `${f.unit}・咖啡因 ${f.caf} mg` : `${f.per100 ? "每 100 g" : f.unit}・${r0(f.kcal)} 大卡`;
    const qty = f.per100 ? `${r0(q * 100)} g` : q;
    const gain = f.caf && !f.p ? `${r0(f.caf * (q || 1))} mg` : `${r0(f.p * (q || defOf(f)))} g`;
    return `<li class="${q ? "done" : ""}" data-id="${f.id}">
      <button class="tick" data-act="toggle" aria-label="${esc(f.name)}"></button>
      <div class="what"><b>${esc(f.name)}</b>${tag}<small>${esc(sub)}</small></div>
      ${q ? `<div class="step"><button data-act="dec" aria-label="減少">−</button><span class="num">${!f.per100 && Number.isInteger(q) && q <= 8 ? pips(q, Math.max(q, defOf(f))) : qty}</span><button data-act="inc" aria-label="增加">＋</button></div>` : ""}
      <div class="gain num">${gain}</div></li>`;
  }
  function renderToday() {
    const t = totals(), d = new Date(day + "T00:00");
    const wk = "日一二三四五六"[d.getDay()];
    const items = dayData().items;
    // 自己拍過／建過的東西，照記過的天數排，常吃的在上面
    const used = id => Object.values(db.days).filter(x => x.items && x.items[id]).length;
    const mine = Object.values(db.custom).filter(f => f.own && !f.hidden).sort((a, b) => used(b.id) - used(a.id) || (b.id > a.id ? 1 : -1))
      .filter((f, i) => i < 12 || items[f.id]);
    const shown = new Set(mine.map(f => f.id));
    const extra = Object.keys(items).filter(id => byId[id] && !shown.has(id) && (byId[id].cat === "db" || byId[id].cat === "out"));
    const dd = dayData(), act = dd.act || {}, m = modeOf(day), kmax = T.kcal[m];
    const bed = (db.days[addDays(day, -1)] || {}).bed || "", sh = sleepH(bed);
    const warn = (v, max) => (v > max ? "over-text" : "");
    view.innerHTML = `
      <div class="datebar">
        <button data-act="prev" aria-label="前一天">‹</button>
        <h1>${digits(String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0"), 2.4)}<span class="sr">${d.getMonth() + 1} 月 ${d.getDate()} 日</span><small>週${wk}${day === todayIso() ? "・今天" : ""}</small></h1>
        <button data-act="next" aria-label="後一天">›</button>
      </div>
      <section class="sum">
        <div class="big">
          <div class="pr">${count("p", r0(t.p), 6)}<small>/ ${T.p} g 蛋白質</small></div>
          <div class="kc">${count("kcal", r0(t.kcal), 5)}<small>/ ${kmax} 大卡上限<br>${t.kcal > kmax ? `超過 ${r0(t.kcal - kmax)}` : `還能吃 ${r0(kmax - t.kcal)}`}</small></div>
        </div>
        <div class="bars">
          ${bar("PR", t.p, T.p, 5, 3)}
          ${bar("KC", t.kcal, kmax, 100, 2, true)}
          ${bar("NA", t.na, T.na, 125, 1, true)}
          ${bar("CF", t.caf, T.caf, 25, 1, true)}
        </div>
      </section>
      <div class="chips">
        ${[["lift", "重訓"], ["cardio", "有氧"]].map(([k, n]) =>
          `<button class="chip act ${act[k] ? "on" : ""}" data-act="${k}" aria-pressed="${!!act[k]}"><i></i>${n}<small>${act[k] ? "已做" : "未做"}</small></button>`).join("")}
        <label class="chip ${bed ? "on" : ""}">昨晚上床<input type="time" data-bed value="${bed}">${sh ? `<span class="num">睡 ${r1(sh)} 小時</span>` : ""}</label>
      </div>
      <h2>01 固定菜單</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "menu").map(row).join("")}</ul>
      <h2>02 飲料</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "drink").map(row).join("")}</ul>
      ${mine.length ? `<h2>03 我的常吃<button class="tidy" data-act="tidy">${tidy ? "完成" : "整理"}</button></h2><ul class="rows">${mine.map(f => tidy
        ? `<li data-id="${f.id}" style="padding-left:14px"><div class="what"><b>${esc(f.name)}</b></div><button class="tidy" data-act="drop">移除</button></li>` : row(f)).join("")}</ul>` : ""}
      ${extra.length ? `<h2>其他</h2><ul class="rows">${extra.map(id => row(byId[id])).join("")}</ul>` : ""}
      <h2>04 外食與其他</h2>
      <div class="adds">
        <button data-act="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>搜尋<small>外食與資料庫</small></button>
        <button data-act="cam"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>拍一下<small>條碼、標示、餐點</small></button>
      </div>`;
  }

  // ---------- 身體 ----------
  // 兩週檢查的門檻：腰圍變化（cm）、體重每週掉太快（kg）、兩筆腰圍至少隔幾天
  const RULE = { waist: 0.5, fast: 1, days: 10 };
  function chart(pts, goal) {
    if (pts.length < 2) return "";
    const vals = pts.map(p => p.v).concat(goal ?? []), min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
    const y = v => 85 - ((v - min) / (max - min)) * 80, span = gap(pts[0].d, pts[pts.length - 1].d) || 1;
    const line = pts.map(p => `${(gap(pts[0].d, p.d) / span) * 300},${y(p.v)}`).join(" ");
    return `<div class="spark"><svg viewBox="0 0 300 90" preserveAspectRatio="none">
      ${goal != null ? `<line x1="0" x2="300" y1="${y(goal)}" y2="${y(goal)}" stroke="#8ff0b4" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""}
      <polyline points="${line}" fill="none" stroke="#e4fbe9" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
      <small style="color:var(--holo-2);font-size:12px">${goal != null ? `腰圍・虛線是目標 ${goal} cm` : "體重"}</small></div>`;
  }
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  function bodyStats() {
    const asc = [...db.body].sort((a, b) => (a.d < b.d ? -1 : 1)), t = todayIso();
    const wIn = (from, to) => asc.filter(e => e.w && gap(e.d, t) >= from && gap(e.d, t) <= to).map(e => e.w);
    const wk = wIn(0, 6), prev = wIn(7, 13), waists = asc.filter(e => e.waist), last = waists[waists.length - 1];
    const ref = last && [...waists].reverse().find(e => gap(e.d, last.d) >= RULE.days);
    const beds = Array.from({ length: 7 }, (_, i) => sleepH((db.days[addDays(t, -1 - i)] || {}).bed)).filter(Boolean);
    let verdict = null;
    if (last && ref) {
      const dW = last.waist - ref.waist, a1 = avg(wk), a0 = avg(prev), txt = `腰圍 ${dW > 0 ? "+" : ""}${r1(dW)} cm（${gap(ref.d, last.d)} 天）`;
      verdict = a1 != null && a0 != null && a0 - a1 > RULE.fast ? [`${txt}，體重掉太快`, "每天加半碗飯"]
        : dW <= -RULE.waist ? [txt, "照做，不用改"]
        : dW < RULE.waist ? [`${txt}，沒有變化`, "每天減半碗飯"]
        : [txt, "每天減一碗飯，留意含糖飲食與宵夜"];
    }
    return { asc, wk, waists, last, beds, verdict };
  }
  function renderBody() {
    const s = bodyStats(), list = [...s.asc].reverse();
    view.innerHTML = `
      <div class="datebar"><h1>身體紀錄</h1></div>
      <div class="tiles">
        <div class="tile"><div class="code">${code("WS")}</div>${s.last ? count("ws", s.last.waist, 4) : digits("--", 4)}<small>腰圍 cm・目標 ${T.waist}</small></div>
        <div class="tile"><div class="code">${code("WT")}</div>${s.wk.length ? count("wt", r1(avg(s.wk)).toFixed(1), 4) : digits("--", 4)}<small>體重 kg・近 7 天平均（${s.wk.length} 天）</small></div>
        <div class="tile"><div class="code">${code("SL")}</div>${s.beds.length ? count("sl", r1(avg(s.beds)).toFixed(1), 4) : digits("--", 4)}<small>睡眠小時・近 7 天（${s.beds.length} 晚）</small></div>
      </div>
      <form class="form" data-form="body">
        <label>體重 kg<input name="w" inputmode="decimal"></label>
        <label>腰圍 cm<input name="waist" inputmode="decimal"></label>
        <button class="primary">記錄</button>
      </form>
      ${chart(s.waists.map(e => ({ d: e.d, v: e.waist })), T.waist) || chart(s.asc.filter(e => e.w).map(e => ({ d: e.d, v: e.w })))}
      <div class="verdict">${s.verdict ? `<small>兩週檢查・${esc(s.verdict[0])}</small><b>${esc(s.verdict[1])}</b>`
        : `<small>兩週檢查</small>腰圍紀錄滿兩筆、相隔 ${RULE.days} 天以上，就會在這裡給調整建議`}</div>
      <h2>紀錄</h2>
      ${list.length ? `<ul class="rows">${list.map(e => `<li style="padding-left:14px"><div class="what"><b class="num">${e.w ? e.w + " kg" : "—"}</b><small>${e.d}</small></div><div class="gain num" style="width:auto">${e.waist ? "腰 " + e.waist + " cm" : ""}</div></li>`).join("")}</ul>`
        : `<p class="empty">體重每週量 3 天以上，腰圍每兩週量一次；都在早上起床、上完廁所後量</p>`}`;
  }

  // ---------- 訓練 ----------
  const e1rm = s => s.kg * (1 + s.reps / 30);
  // 最近一次和 2–4 週前比：1 進步、-1 退步、0 持平、null 還沒得比
  function trend(sets) {
    if (!sets.length) return null;
    const best = {}; for (const s of sets) best[s.d] = Math.max(best[s.d] || 0, e1rm(s));
    const dates = Object.keys(best).sort(), L = dates[dates.length - 1];
    const refs = dates.filter(d => gap(d, L) >= 14 && gap(d, L) <= 28).map(d => best[d]);
    if (!refs.length) return null;
    const r = best[L] / Math.max(...refs);
    return r > 1.01 ? 1 : r < 0.99 ? -1 : 0;
  }
  // 該日期所在週（週一起算）做了幾次
  function weekCount(k, d) {
    const dow = (new Date(d + "T00:00").getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => db.days[addDays(d, i - dow)]).filter(x => x && x.act && x.act[k]).length;
  }
  function renderLift() {
    const t = todayIso(), dow = (new Date(t + "T00:00").getDay() + 6) % 7;
    const week = Array.from({ length: dow + 1 }, (_, i) => (db.days[addDays(t, -i)] || {}).act || {});
    const names = window.LIFTS.concat(db.liftNames);
    view.innerHTML = `<div class="datebar"><h1>訓練紀錄</h1></div>
      <div class="tiles">
        <div class="tile"><div class="code">${code("LF")}</div>${pips(week.filter(a => a.lift).length, T.liftDays)}<small>本週重訓 ${week.filter(a => a.lift).length} / ${T.liftDays}</small></div>
        <div class="tile"><div class="code">${code("CD")}</div>${count("cd", week.filter(a => a.cardio).length, 4)}<small>本週有氧次數</small></div>
      </div>` + names.map(name => {
      const sets = db.lifts[name] || [], last = sets[sets.length - 1], tr = trend(sets);
      const today = sets.filter(s => s.d === t).length;
      const arrow = tr === 1 ? `<span class="up">↑ 進步</span>・` : tr === -1 ? `<span class="down">↓ 退步</span>・` : tr === 0 ? "持平・" : "";
      return `<section class="lift"><header><b>${esc(name)}</b><small class="num">${arrow}${last ? `上次 ${last.kg} kg × ${last.reps}` : "還沒有紀錄"}${today ? `・今天 ${today} 組` : ""}</small></header>
        <form class="form" data-form="lift" data-name="${esc(name)}">
          <label>重量 kg<input name="kg" inputmode="decimal" value="${last ? last.kg : ""}"></label>
          <label>次數<input name="reps" inputmode="numeric" value="${last ? last.reps : ""}"></label>
          <button class="primary">記一組</button>
        </form></section>`;
    }).join("") + `<form class="form" data-form="newlift"><label>新增動作<input name="name" autocomplete="off"></label><button class="primary">新增</button></form>
      <p class="src">箭頭是最近一次和 2–4 週前相比（以重量和次數換算）</p>`;
  }

  const render = () => { ({ today: renderToday, body: renderBody, lift: renderLift })[tab](); animate(); };

  // ---------- 事件 ----------
  function shiftDay(n) { day = addDays(day, n); render(); }
  view.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const li = b.closest("li"), id = li && li.dataset.id, items = dayData().items, act = b.dataset.act;
    if (act === "prev") return shiftDay(-1);
    if (act === "next") return shiftDay(1);
    if (act === "search") return openSheet();
    if (act === "cam") return openScan();
    if (act === "tidy") return (tidy = !tidy, render());
    if (act === "drop") { db.custom[id].hidden = true; save(); return render(); } // 只從常吃清單藏起來，過去的紀錄照算
    const dd = dayData();
    if (act === "lift" || act === "cardio") {
      (dd.act ||= {})[act] = !dd.act[act];
      const on = dd.act[act], before = T.kcal[modeOf(day)];
      const after = T.kcal[modeOf(day)], name = act === "lift" ? "重訓" : "有氧";
      on ? sfx.ok() : sfx.drain();
      toast(`${on ? "已記" : "已取消"}${name}・本週 ${weekCount(act, day)} 次${after !== before ? `・上限改 ${after}` : ""}`);
    }
    if (act === "toggle") items[id] ? delete items[id] : (items[id] = defOf(byId[id]));
    const step = byId[id] && byId[id].per100 ? 0.5 : 1;
    if (act === "inc") items[id] = +((items[id] || 0) + step).toFixed(2);
    if (act === "dec") (items[id] || 0) - step > 0.001 ? items[id] = +(items[id] - step).toFixed(2) : delete items[id];
    const reached = totals().p >= T.p; // 蛋白質第一次達標時響一次
    if (reached && !dd.hit) sfx.full();
    reached ? (dd.hit = true) : delete dd.hit;
    save(); render();
  });
  view.addEventListener("change", e => {
    if (!e.target.matches("[data-bed]")) return;
    const prev = (db.days[addDays(day, -1)] ||= { items: {} });
    e.target.value ? (prev.bed = e.target.value) : delete prev.bed;
    save(); render();
  });
  view.addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target, num = n => parseFloat(f.elements[n].value) || null;
    if (f.dataset.form === "body") {
      const w = num("w"), waist = num("waist");
      if (!w && !waist) return sfx.no(), toast("請輸入體重或腰圍");
      db.body = db.body.filter(x => x.d !== todayIso()).concat({ d: todayIso(), w, waist });
    } else if (f.dataset.form === "newlift") {
      const name = f.elements.name.value.trim();
      if (!name) return toast("請輸入動作名稱");
      if (window.LIFTS.concat(db.liftNames).includes(name)) return toast("已經有這個動作");
      db.liftNames.push(name);
    } else {
      const kg = num("kg"), reps = num("reps");
      if (!kg || !reps) return toast("請輸入重量和次數");
      (db.lifts[f.dataset.name] ||= []).push({ d: todayIso(), kg, reps });
      const td = (db.days[todayIso()] ||= { items: {} }); // 記了重量就算今天有重訓
      (td.act ||= {}).lift = true;
    }
    save(); render(); sfx.ok(); toast("已記錄");
  });
  document.querySelector(".tabs").addEventListener("click", e => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    tab = b.dataset.tab; sfx.tab();
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
    render(); scrollTo(0, 0);
  });

  // ---------- 搜尋抽屜 ----------
  const sheet = $("#sheet"), q = $("#q"), results = $("#results");
  // 衛福部食品營養成分資料庫：第一次開搜尋才載入（約 500 KB）
  let gov = null, govLoading = false;
  function loadGov() {
    if (gov || govLoading) return;
    govLoading = true;
    const sc = document.createElement("script");
    sc.src = "tfnd.js?v=23";
    sc.onload = () => {
      gov = window.TFND.foods.map(g => ({
        id: "t:" + g.id, cat: "db", per100: true, src: "gov", unit: "100 g",
        name: g.n + (g.st && g.st.split(",")[0].length <= 6 ? `（${g.st.split(",")[0]}）` : ""), key: (g.n + " " + g.al).toLowerCase(),
        kcal: g.kcal, p: g.p, f: g.f || 0, c: g.c || 0, na: g.na || 0, fe: g.fe || 0, note: g.cat
      }));
      if (!sheet.hidden) fill();
    };
    sc.onerror = () => { govLoading = false; toast("食品資料庫載入失敗"); };
    document.head.appendChild(sc);
  }
  function rank(g, k) {
    const n = g.name.toLowerCase();
    return n === k ? 0 : n.startsWith(k) ? 1 : n.includes(k) ? 2 : 3;
  }
  function li(f) {
    const tag = f.src === "est" ? `<span class="est">估</span>` : "";
    const sub = f.per100 ? `衛福部・${esc(f.note)}・每 100 g・${r0(f.kcal)} 大卡・鈉 ${r0(f.na)} mg`
      : `${esc(f.unit)}・${r0(f.kcal)} 大卡・鈉 ${r0(f.na)} mg`;
    return `<li data-id="${f.id}"><div class="what"><b>${esc(f.name)}</b>${tag}<small>${sub}</small></div><div class="gain num">${r0(f.p)} g</div></li>`;
  }
  function fill() {
    const k = q.value.trim().toLowerCase();
    const order = { out: 0, db: 1, menu: 2, drink: 3 };
    const mine = FOODS.concat(Object.values(db.custom).filter(f => f.own))
      .filter(f => !k || f.name.toLowerCase().includes(k)).sort((a, b) => order[a.cat] - order[b.cat]);
    let more = [];
    if (k && gov) more = gov.filter(g => g.key.includes(k)).sort((a, b) => rank(a, k) - rank(b, k)).slice(0, 40);
    const note = k && !gov ? `<li><div class="what"><small>正在載入食品資料庫…</small></div></li>` : "";
    results.innerHTML = (mine.length + more.length)
      ? mine.map(li).join("") + more.map(li).join("") + note
      : `<li><div class="what"><small>${k ? "找不到，可換個說法或之後用拍照、條碼新增" : ""}</small></div></li>${note}`;
  }
  function openSheet() { sheet.hidden = false; q.value = ""; loadGov(); fill(); q.focus(); }
  const closeSheet = () => (sheet.hidden = true);
  q.addEventListener("input", fill);
  $("#sheet-close").addEventListener("click", closeSheet);
  sheet.addEventListener("click", e => { if (e.target === sheet) closeSheet(); });
  results.addEventListener("click", e => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const id = li.dataset.id;
    if (!byId[id]) { // 資料庫食物：存一份快照，之後不依賴資料庫
      const g = gov.find(x => x.id === id);
      db.custom[id] = byId[id] = { id, cat: "db", per100: true, src: "gov", unit: "100 g", name: g.name, kcal: g.kcal, p: g.p, f: g.f, c: g.c, na: g.na, note: g.note };
    }
    const items = dayData().items, step = byId[id].per100 ? 0.5 : 1;
    items[id] = +((items[id] || 0) + (byId[id].per100 && !items[id] ? 1 : step)).toFixed(2);
    save(); closeSheet(); render(); toast(`已加入 ${byId[id].name}`);
  });

  $("#own").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target, name = f.elements.name.value.trim(), kcal = parseFloat(f.elements.kcal.value), p = parseFloat(f.elements.p.value);
    if (!name || !(kcal >= 0) || !(p >= 0)) return toast("請輸入名稱、大卡和蛋白質");
    const id = "own:" + Date.now();
    db.custom[id] = byId[id] = { id, cat: "out", own: true, src: "est", unit: "份", name, kcal, p, f: 0, c: 0, na: 0 };
    dayData().items[id] = 1;
    f.reset(); save(); closeSheet(); render(); sfx.ok(); toast(`已加入 ${name}`);
  });

  // ---------- 拍一下：同一個相機認條碼、拍標示、拍餐點 ----------
  const scan = $("#scan"), video = $("#cam"), scanMsg = $("#scan-msg"), shot = $("#shot"), ai = $("#ai"), aiBody = $("#ai-body");
  const AI_ERR = { no_key: "還沒設定 AI 金鑰", quota: "今天的免費額度用完了，晚點再試", busy: "AI 目前忙線，過一會再拍一次", no_sync: "要先開啟雲端同步", forbidden: "雲端還沒有你的資料，等同步完成再試" };
  const AI_FIELDS = [["kcal", "大卡"], ["p", "蛋白質 g"], ["na", "鈉 mg"], ["caf", "咖啡因 mg"]];
  let found = null, pending = "", pendingName = ""; // pending：掃到但還沒有資料的條碼，下一張照片跟它綁在一起
  let reader = null, looking = false;
  const loadZxing = () => window.ZXing ? Promise.resolve() : new Promise((ok, no) => {
    const sc = document.createElement("script"); sc.src = "vendor/zxing.min.js"; sc.onload = ok; sc.onerror = no; document.head.appendChild(sc);
  });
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
  async function openScan() {
    pending = pendingName = ""; looking = false; scan.hidden = false; paintScan("開啟相機中…");
    try {
      await loadZxing();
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
    stopCam(); ai.hidden = false; found = null; aiBody.innerHTML = `<p class="empty">分析中…</p>`;
    try {
      const out = await SYNC.estimate("image/jpeg", image);
      if (code && name && out.kind === "label" && out.items.length === 1) out.items[0].name = name;
      found = { ...out, code }; showFound(); sfx.ok();
    } catch (e) { sfx.no(); aiBody.innerHTML = `<p class="empty">${AI_ERR[e.message] || "分析失敗，請再試一次"}</p><button class="primary" data-ai="retry">再拍一次</button>`; }
  }
  const needSync = () => (SYNC.on ? false : (toast("要先開啟雲端同步（頁面最下面）"), true));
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

  function showFound() {
    const from = found.kind === "label" ? "抄自標示，每份 " : found.kind === "off" ? "公開資料庫，請對一下包裝・" : found.kind === "hand" ? "照包裝填，" : "AI 估計，";
    aiBody.innerHTML = found.items.length ? found.items.map((it, i) => `<fieldset data-i="${i}">
        <label class="pick"><input type="checkbox" name="use" checked><input name="name" value="${esc(it.name)}" aria-label="名稱"></label>
        <small>${from}${esc(it.unit)}${it.note ? "・" + esc(it.note) : ""}</small>
        <div class="nums">${AI_FIELDS.map(([k, n]) => `<label>${n}<input name="${k}" inputmode="decimal" value="${r1(it[k] || 0)}"></label>`).join("")}</div>
      </fieldset>`).join("") + `<button class="primary" data-ai="add">加入今天</button><button class="ghost" data-ai="keep">只存起來</button>`
      : `<p class="empty">照片裡認不出食物或營養標示</p><button class="primary" data-ai="retry">再拍一次</button>`;
  }
  function store(eat) {
    let n = 0;
    aiBody.querySelectorAll("fieldset").forEach(fs => {
      const el = k => fs.querySelector(`[name="${k}"]`), it = found.items[+fs.dataset.i];
      if (!el("use").checked) return;
      const num = k => Math.max(0, parseFloat(el(k).value) || 0), id = `own:${Date.now()}-${n++}`;
      db.custom[id] = byId[id] = { id, cat: "out", own: true, src: found.kind === "label" || found.kind === "hand" ? "label" : "est", unit: it.unit || "份",
        name: el("name").value.trim() || it.name || "未命名食品", kcal: num("kcal"), p: num("p"), f: it.f || 0, c: it.c || 0, na: num("na"), caf: num("caf") };
      if (eat) dayData().items[id] = 1;
      if (found.code && !db.barcodes[found.code]) db.barcodes[found.code] = id; // 同一個條碼下次直接加
    });
    if (!n) return toast("沒有勾選任何品項");
    found = null; pending = pendingName = ""; save(); ai.hidden = true; render(); sfx.ok(); toast(eat ? `已加入 ${n} 項` : `已存到我的常吃`);
  }
  ai.addEventListener("click", e => {
    const act = e.target.dataset.ai;
    if (e.target === ai || e.target.id === "ai-close") return (pending = pendingName = "", ai.hidden = true);
    if (act === "retry") { const code = pending || (found && found.code) || "", name = pendingName; ai.hidden = true; openScan(); pending = code; pendingName = name; if (code) paintScan("翻到營養標示，按快門"); return; }
    if ((act === "add" || act === "keep") && found) store(act === "add");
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

  // ---------- 雲端同步 ----------
  const cloud = $("#cloud");
  const CLOUD_TEXT = { off: "雲端未開啟", syncing: "同步中…", ok: "雲端已同步", offline: "離線，連上後再同步", unsupported: "這個瀏覽器不支援雲端同步" };
  function paintCloud(s) {
    cloud.innerHTML = `・${CLOUD_TEXT[s]}` + (s === "off" ? `<button data-cloud="enable">開啟雲端同步</button>`
      : SYNC.on ? `<button data-cloud="link">複製鑰匙連結</button>` : "");
  }
  cloud.addEventListener("click", async e => {
    const act = e.target.dataset.cloud; if (!act) return;
    if (act === "enable") { await SYNC.enable(); return toast(SYNC.status === "ok" ? "已開啟，資料已加密上傳" : "已開啟，連上網路後會上傳"); }
    try { await navigator.clipboard.writeText(SYNC.link); toast("已複製。這條連結就是鑰匙，別外傳"); }
    catch { toast("複製失敗，請直接複製網址列"); }
  });
  // 兩邊都改過時的合併：同一天、同一筆以這台為準，其餘取聯集
  function mergeDb(local, remote) {
    const byDate = {}; for (const e of [...(remote.body || []), ...(local.body || [])]) byDate[e.d] = e;
    const lifts = { ...remote.lifts };
    for (const [n, sets] of Object.entries(local.lifts || {})) if (!lifts[n] || sets.length >= lifts[n].length) lifts[n] = sets;
    const days = { ...remote.days };
    for (const [d, l] of Object.entries(local.days || {})) {
      const r = days[d] || {};
      days[d] = { ...r, ...l, items: { ...r.items, ...l.items }, ...(r.act || l.act ? { act: { ...r.act, ...l.act } } : {}) };
    }
    return { days, body: Object.values(byDate), lifts,
      custom: { ...remote.custom, ...local.custom }, barcodes: { ...remote.barcodes, ...local.barcodes }, liftNames: [...new Set([...(remote.liftNames || []), ...(local.liftNames || [])])] };
  }
  const hasData = () => Object.keys(db.days).length + db.body.length + Object.keys(db.lifts).length > 0;
  if (window.SYNC) SYNC.start({
    get: () => db, merge: mergeDb, hasData, onStatus: paintCloud,
    set(next) {
      for (const k of Object.keys(db)) delete db[k];
      Object.assign(db, { days: {}, body: [], lifts: {}, custom: {}, liftNames: [], barcodes: {} }, next);
      localStorage.setItem(KEY, JSON.stringify(db));
      Object.assign(byId, db.custom); render();
    },
  });
  else cloud.textContent = "";

  render();
})();
