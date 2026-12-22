// 這台裝置上的紀錄：讀、寫、目前在看哪一天。
import { iso } from "./core.js?v=32";
import { FOODS } from "./foods.js?v=32";

const KEY = "health.v1";
const blank = () => ({ days: {}, body: [], lifts: {}, custom: {}, liftNames: [], barcodes: {}, plans: {} });
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export const db = Object.assign(blank(), load());
export const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
Object.assign(byId, db.custom); // 之前從資料庫加過的食物，營養值留一份，不受資料庫更新影響

let changed = () => {};
export const onSave = fn => (changed = fn);
export const save = () => { localStorage.setItem(KEY, JSON.stringify(db)); changed(); };
// 同步拿到新內容時整份換掉
export function replaceDb(next) {
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, blank(), next);
  localStorage.setItem(KEY, JSON.stringify(db));
  Object.assign(byId, db.custom);
}

export const todayIso = () => iso(new Date());
export const state = { tab: "today", day: todayIso(), tidy: false };
const EMPTY = Object.freeze({ items: Object.freeze({}) });
export const peek = (d = state.day) => db.days[d] || EMPTY; // 只看，不建立
export const dayData = (d = state.day) => (db.days[d] ||= { items: {} }); // 要改才用
