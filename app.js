(() => {
  const KEY = "health.v1";
  const FOODS = window.FOODS, T = window.TARGETS;
  const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
  const $ = s => document.querySelector(s);
  const view = $("#view");

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const db = Object.assign({ days: {}, body: [], lifts: {}, custom: {}, liftNames: [] }, load());
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  Object.assign(byId, db.custom); // 之前從資料庫加過的食物，營養值留一份，不受資料庫更新影響

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = () => iso(new Date());
  let tab = "today", day = todayIso();
  const dayData = () => (db.days[day] ||= { items: {} });
  const r0 = n => Math.round(n), r1 = n => Math.round(n * 10) / 10;
  const addDays = (d, n) => { const x = new Date(d + "T00:00"); x.setDate(x.getDate() + n); return iso(x); };
  const gap = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
  // 重訓日／休息日：手動選過就照選的；沒選時平日當重訓日、週末當休息日
  const modeOf = d => (db.days[d] && db.days[d].mode) || ([0, 6].includes(new Date(d + "T00:00").getDay()) ? "rest" : "train");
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

  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 1800);
  }

  // ---------- 今日 ----------
  const pct = (v, max) => Math.min(100, (v / max) * 100);
  function row(f) {
    const q = dayData().items[f.id] || 0;
    const tag = f.src === "est" ? `<span class="est">估</span>` : "";
    const sub = f.caf ? `${f.unit}・咖啡因 ${f.caf} mg` : `${f.per100 ? "每 100 g" : f.unit}・${r0(f.kcal)} 大卡`;
    const qty = f.per100 ? `${r0(q * 100)} g` : q;
    const gain = f.caf && !f.p ? `${r0(f.caf * (q || 1))} mg` : `${r0(f.p * (q || defOf(f)))} g`;
    return `<li class="${q ? "done" : ""}" data-id="${f.id}">
      <button class="tick" data-act="toggle" aria-label="${esc(f.name)}"></button>
      <div class="what"><b>${esc(f.name)}</b>${tag}<small>${esc(sub)}</small></div>
      ${q ? `<div class="step"><button data-act="dec" aria-label="減少">−</button><span class="num">${qty}</span><button data-act="inc" aria-label="增加">＋</button></div>` : ""}
      <div class="gain num">${gain}</div></li>`;
  }
  function renderToday() {
    const t = totals(), d = new Date(day + "T00:00");
    const wk = "日一二三四五六"[d.getDay()];
    const items = dayData().items;
    const extra = Object.keys(items).filter(id => byId[id] && (byId[id].cat === "db" || byId[id].cat === "out"));
    const dd = dayData(), act = dd.act || {}, m = modeOf(day), kmax = T.kcal[m];
    const bed = (db.days[addDays(day, -1)] || {}).bed || "", sh = sleepH(bed);
    const warn = (v, max) => (v > max ? "over-text" : "");
    view.innerHTML = `
      <div class="datebar">
        <button data-act="prev" aria-label="前一天">‹</button>
        <h1>${d.getMonth() + 1} 月 ${d.getDate()} 日<small>週${wk}${day === todayIso() ? "・今天" : ""}</small></h1>
        <button data-act="next" aria-label="後一天">›</button>
      </div>
      <section class="sum">
        <div class="sum-two">
          <div><b class="num">${r0(t.p)}</b><span>/ ${T.p} g 蛋白質</span><div class="bar"><i style="width:${pct(t.p, T.p)}%"></i></div></div>
          <div><b class="num ${warn(t.kcal, kmax)}">${r0(t.kcal)}</b><span>/ ${kmax} 大卡</span><div class="bar ${t.kcal > kmax ? "over" : ""}"><i style="width:${pct(t.kcal, kmax)}%"></i></div></div>
        </div>
        <div class="sum-foot">
          <span class="num ${warn(t.na, T.na)}">鈉 ${r0(t.na)} / ${T.na} mg</span>
          <span class="num ${warn(t.caf, T.caf)}">咖啡因 ${r0(t.caf)} / ${T.caf} mg</span>
        </div>
      </section>
      <div class="chips">
        <button class="mode ${m}" data-act="mode">${m === "train" ? "重訓日" : "休息日"}・${T.kcal[m]} 大卡</button>
      </div>
      <div class="chips">
        <button class="chip ${act.lift ? "on" : ""}" data-act="lift">重訓</button>
        <button class="chip ${act.cardio ? "on" : ""}" data-act="cardio">有氧</button>
        <label class="chip ${bed ? "on" : ""}">前一晚上床<input type="time" data-bed value="${bed}">${sh ? `<span class="num">睡 ${r1(sh)} 小時</span>` : ""}</label>
      </div>
      <h2>固定菜單</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "menu").map(row).join("")}</ul>
      <h2>飲料</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "drink").map(row).join("")}</ul>
      ${extra.length ? `<h2>其他</h2><ul class="rows">${extra.map(id => row(byId[id])).join("")}</ul>` : ""}
      <h2>外食與其他</h2>
      <div class="adds">
        <button data-act="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>搜尋<small>外食與資料庫</small></button>
        <button data-act="scan"><svg viewBox="0 0 24 24"><path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3M8 9v6M11 9v6M14 9v6M17 9v6"/></svg>掃條碼<small>尚未接上</small></button>
        <button data-act="photo"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>拍照估算<small>尚未接上</small></button>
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
      ${goal != null ? `<line x1="0" x2="300" y1="${y(goal)}" y2="${y(goal)}" stroke="#2c7a4b" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>` : ""}
      <polyline points="${line}" fill="none" stroke="#1b1c19" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
      <small style="color:var(--mute);font-size:12px">${goal != null ? `腰圍・虛線是目標 ${goal} cm` : "體重"}</small></div>`;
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
        <div class="tile"><b class="num">${s.last ? s.last.waist + " cm" : "—"}</b><small>腰圍・目標 ${T.waist}</small></div>
        <div class="tile"><b class="num">${s.wk.length ? r1(avg(s.wk)) + " kg" : "—"}</b><small>近 7 天平均（${s.wk.length} 天）</small></div>
        <div class="tile"><b class="num">${s.beds.length ? r1(avg(s.beds)) + " 小時" : "—"}</b><small>近 7 天睡眠（${s.beds.length} 晚）</small></div>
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
  function renderLift() {
    const t = todayIso(), dow = (new Date(t + "T00:00").getDay() + 6) % 7;
    const week = Array.from({ length: dow + 1 }, (_, i) => (db.days[addDays(t, -i)] || {}).act || {});
    const names = window.LIFTS.concat(db.liftNames);
    view.innerHTML = `<div class="datebar"><h1>訓練紀錄</h1></div>
      <div class="tiles">
        <div class="tile"><b class="num">${week.filter(a => a.lift).length} / ${T.liftDays}</b><small>本週重訓</small></div>
        <div class="tile"><b class="num">${week.filter(a => a.cardio).length} 次</b><small>本週有氧</small></div>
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

  const render = () => ({ today: renderToday, body: renderBody, lift: renderLift })[tab]();

  // ---------- 事件 ----------
  function shiftDay(n) { day = addDays(day, n); render(); }
  view.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const li = b.closest("li"), id = li && li.dataset.id, items = dayData().items, act = b.dataset.act;
    if (act === "prev") return shiftDay(-1);
    if (act === "next") return shiftDay(1);
    if (act === "search") return openSheet();
    if (act === "scan" || act === "photo") return toast("這個功能還沒接上");
    const dd = dayData();
    if (act === "mode") dd.mode = modeOf(day) === "train" ? "rest" : "train";
    if (act === "lift" || act === "cardio") {
      (dd.act ||= {})[act] = !dd.act[act];
      if (act === "lift" && dd.act.lift) dd.mode = "train";
    }
    if (act === "toggle") items[id] ? delete items[id] : (items[id] = defOf(byId[id]));
    const step = byId[id] && byId[id].per100 ? 0.5 : 1;
    if (act === "inc") items[id] = +((items[id] || 0) + step).toFixed(2);
    if (act === "dec") (items[id] || 0) - step > 0.001 ? items[id] = +(items[id] - step).toFixed(2) : delete items[id];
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
      if (!w && !waist) return toast("請輸入體重或腰圍");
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
      (td.act ||= {}).lift = true; td.mode = "train";
    }
    save(); render(); toast("已記錄");
  });
  document.querySelector(".tabs").addEventListener("click", e => {
    const b = e.target.closest("[data-tab]"); if (!b) return;
    tab = b.dataset.tab;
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
    sc.src = "tfnd.js?v=2";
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
    f.reset(); save(); closeSheet(); render(); toast(`已加入 ${name}`);
  });

  render();
})();
