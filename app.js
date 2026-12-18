(() => {
  const KEY = "health.v1";
  const FOODS = window.FOODS, T = window.TARGETS;
  const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
  const $ = s => document.querySelector(s);
  const view = $("#view");

  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const db = Object.assign({ days: {}, body: [], lifts: {}, custom: {} }, load());
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  Object.assign(byId, db.custom); // 之前從資料庫加過的食物，營養值留一份，不受資料庫更新影響

  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = () => iso(new Date());
  let tab = "today", day = todayIso();
  const dayData = () => (db.days[day] ||= { items: {} });
  const r0 = n => Math.round(n);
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
  function mini(label, v, max, unit, limit) {
    const over = limit && v > max;
    return `<div><label>${label}</label><b class="num ${over ? "over-text" : ""}">${r0(v)}</b><em>/ ${max} ${unit}</em>
      <div class="bar ${over ? "over" : ""}"><i style="width:${pct(v, max)}%"></i></div></div>`;
  }
  function row(f) {
    const q = dayData().items[f.id] || 0;
    const tag = f.src === "est" ? `<span class="est">估</span>` : "";
    const sub = f.caf ? `${f.unit}・咖啡因 ${f.caf} mg` : `${f.per100 ? "每 100 g" : f.unit}・${r0(f.kcal)} 大卡`;
    const qty = f.per100 ? `${r0(q * 100)} g` : q;
    const gain = f.caf && !f.p ? `${r0(f.caf * (q || 1))} mg` : `${r0(f.p * (q || f.def || 1))} g`;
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
    const extra = Object.keys(items).filter(id => byId[id] && byId[id].cat === "db");
    view.innerHTML = `
      <div class="datebar">
        <button data-act="prev" aria-label="前一天">‹</button>
        <h1>${d.getMonth() + 1} 月 ${d.getDate()} 日<small>週${wk}${day === todayIso() ? "・今天" : ""}</small></h1>
        <button data-act="next" aria-label="後一天">›</button>
      </div>
      <section class="sum">
        <div class="sum-main"><b class="num">${r0(t.p)}</b><span>/ ${T.p} g 蛋白質</span></div>
        <div class="bar"><i style="width:${pct(t.p, T.p)}%"></i></div>
        <div class="sum-sub">
          ${mini("熱量", t.kcal, T.kcal, "大卡")}
          ${mini("鈉", t.na, T.na, "mg", true)}
          ${mini("咖啡因", t.caf, T.caf, "mg", true)}
        </div>
      </section>
      <h2>固定菜單</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "menu").map(row).join("")}</ul>
      <h2>飲料</h2>
      <ul class="rows">${FOODS.filter(f => f.cat === "drink").map(row).join("")}</ul>
      ${extra.length ? `<h2>其他</h2><ul class="rows">${extra.map(id => row(byId[id])).join("")}</ul>` : ""}
      <h2>外食與其他</h2>
      <div class="adds">
        <button data-act="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>搜尋<small>資料庫</small></button>
        <button data-act="scan"><svg viewBox="0 0 24 24"><path d="M4 8V5h3M20 8V5h-3M4 16v3h3M20 16v3h-3M8 9v6M11 9v6M14 9v6M17 9v6"/></svg>掃條碼<small>尚未接上</small></button>
        <button data-act="photo"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>拍照估算<small>尚未接上</small></button>
      </div>`;
  }

  // ---------- 身體 ----------
  function spark(vals) {
    if (vals.length < 2) return "";
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * 300},${80 - ((v - min) / span) * 70}`).join(" ");
    return `<div class="spark"><svg viewBox="0 -5 300 95" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#2c7a4b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></div>`;
  }
  function renderBody() {
    const list = [...db.body].sort((a, b) => (a.d < b.d ? 1 : -1));
    view.innerHTML = `
      <div class="datebar"><h1>身體紀錄</h1></div>
      <form class="form" data-form="body">
        <label>體重 kg<input name="w" inputmode="decimal" placeholder="77.5"></label>
        <label>腰圍 cm<input name="waist" inputmode="decimal" placeholder="88"></label>
        <button class="primary">記錄</button>
      </form>
      ${spark([...list].reverse().map(e => e.w).filter(Boolean))}
      <h2>紀錄</h2>
      ${list.length ? `<ul class="rows">${list.map(e => `<li style="padding-left:14px"><div class="what"><b class="num">${e.w ? e.w + " kg" : "—"}</b><small>${e.d}</small></div><div class="gain num" style="width:auto">${e.waist ? "腰 " + e.waist + " cm" : ""}</div></li>`).join("")}</ul>`
        : `<p class="empty">早上空腹量一次體重，每週量一次腰圍</p>`}`;
  }

  // ---------- 訓練 ----------
  function renderLift() {
    view.innerHTML = `<div class="datebar"><h1>訓練紀錄</h1></div>` + window.LIFTS.map(name => {
      const sets = db.lifts[name] || [], last = sets[sets.length - 1];
      const today = sets.filter(s => s.d === todayIso()).length;
      return `<section class="lift"><header><b>${name}</b><small class="num">${last ? `上次 ${last.kg} kg × ${last.reps}` : "還沒有紀錄"}${today ? `・今天 ${today} 組` : ""}</small></header>
        <form class="form" data-form="lift" data-name="${name}">
          <label>重量 kg<input name="kg" inputmode="decimal" value="${last ? last.kg : ""}"></label>
          <label>次數<input name="reps" inputmode="numeric" value="${last ? last.reps : ""}"></label>
          <button class="primary">記一組</button>
        </form></section>`;
    }).join("");
  }

  const render = () => ({ today: renderToday, body: renderBody, lift: renderLift })[tab]();

  // ---------- 事件 ----------
  function shiftDay(n) { const d = new Date(day + "T00:00"); d.setDate(d.getDate() + n); day = iso(d); render(); }
  view.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const li = b.closest("li"), id = li && li.dataset.id, items = dayData().items, act = b.dataset.act;
    if (act === "prev") return shiftDay(-1);
    if (act === "next") return shiftDay(1);
    if (act === "search") return openSheet();
    if (act === "scan" || act === "photo") return toast("這個功能還沒接上");
    if (act === "toggle") items[id] ? delete items[id] : (items[id] = byId[id].def || 1);
    const step = byId[id] && byId[id].per100 ? 0.5 : 1;
    if (act === "inc") items[id] = +((items[id] || 0) + step).toFixed(2);
    if (act === "dec") (items[id] || 0) - step > 0.001 ? items[id] = +(items[id] - step).toFixed(2) : delete items[id];
    save(); render();
  });
  view.addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target, num = n => parseFloat(f.elements[n].value) || null;
    if (f.dataset.form === "body") {
      const w = num("w"), waist = num("waist");
      if (!w && !waist) return toast("請輸入體重或腰圍");
      db.body = db.body.filter(x => x.d !== todayIso()).concat({ d: todayIso(), w, waist });
    } else {
      const kg = num("kg"), reps = num("reps");
      if (!kg || !reps) return toast("請輸入重量和次數");
      (db.lifts[f.dataset.name] ||= []).push({ d: todayIso(), kg, reps });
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
    sc.src = "tfnd.js?v=1";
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
    const mine = FOODS.filter(f => !k || f.name.toLowerCase().includes(k));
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

  render();
})();
