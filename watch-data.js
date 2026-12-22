// Garmin 資料的解讀：路徑、欄位、分類。不碰畫面、不連線，網頁、tools/read.mjs、測試共用。
// 欄位依官方規格（2026-12-22 讀取 developer.garmin.com 的 Personal API Swagger）。手錶沒有的項目一律回 null，畫面就不顯示。
// 2026-12-22 用真實資料核對過：lastSyncTimestampGMT 實際是空的，「資料到幾點」改看最後一筆心率；沒資料的日子睡眠會回一筆全空的。
export const PATHS = {
  today: d => `/usersummary-service/usersummary/daily?calendarDate=${d}`,
  days: (a, b) => `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`, // 一次最多一年
  heart: d => `/wellness-service/wellness/dailyHeartRate?date=${d}`,
  sleep: (a, b) => `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`, // 一次最多 31 天
  hrv: (a, b) => `/hrv-service/hrv/daily/${a}/${b}`,
  acts: (a, b) => `/activitylist-service/activities/search/activities?startDate=${a}&endDate=${b}&limit=50`,
};
const pos = v => (typeof v === "number" && v > 0 ? v : null); // Garmin 用 0、-1、-2 表示沒有資料
const dateOf = v => (typeof v === "string" ? v.slice(0, 10) : v && (v.localDate || (v.date || "").slice(0, 10))) || null;
const epoch = v => { if (typeof v === "number") return v; if (typeof v !== "string") return null; const t = Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(v) ? v : v.replace(" ", "T") + "Z"); return isNaN(t) ? null : t; };
// 當地時間 → "HH:MM"（字串直接取，數字是把當地時間當成 UTC 的毫秒）
const clock = v => (typeof v === "number" ? new Date(v).toISOString().slice(11, 16) : typeof v === "string" ? (v.match(/[T ](\d\d:\d\d)/) || [])[1] || null : null);

export function parseToday(x) {
  if (!x) return null;
  return { date: dateOf(x.calendarDate), sync: epoch(x.lastSyncTimestampGMT), kcal: pos(x.totalKilocalories), active: x.activeKilocalories ?? null, steps: x.totalSteps ?? null,
    rhr: pos(x.restingHeartRate), stress: pos(x.averageStressLevel), battery: pos(x.bodyBatteryMostRecentValue) };
}
// 心率曲線：[[毫秒, 心率], …]，沒戴錶的空格去掉
export function parseHeart(x) {
  const cols = (x && x.heartRateValueDescriptors) || [], at = (re, i) => (cols.find(c => re.test(c.key)) || { index: i }).index;
  const t = at(/time/i, 0), h = at(/heart/i, 1);
  return ((x && x.heartRateValues) || []).map(v => [epoch(v[t]), pos(v[h])]).filter(v => v[0] && v[1]);
}
export function parseSleep(list) {
  return Object.fromEntries((list || []).filter(x => pos(x.sleepTimeSeconds)).map(x => [dateOf(x.calendarDate), {
    h: Math.round(x.sleepTimeSeconds / 360) / 10, from: clock(x.sleepStartTimestampLocal), to: clock(x.sleepEndTimestampLocal),
    deep: Math.round((x.deepSleepSeconds || 0) / 360) / 10, score: pos(((x.sleepScores || {}).overall || {}).value) }]));
}
// 手錶離線那天只會有一點靜止消耗、沒有步數也沒有心率：不完整，不算進趨勢
export function parseDays(x) {
  return Object.fromEntries(((x && x.data) || []).map(d => [dateOf(d.calendarDate), {
    kcal: pos((d.calories || {}).burnedTotal), steps: ((d.movement || {}).steps || {}).value ?? null, rhr: pos((d.heartRate || {}).restingValue),
    stress: pos((d.stress || {}).avgLevel), battery: pos((d.bodyBattery || {}).maxValue) }]).filter(([d, v]) => d && (v.steps || v.rhr)));
}
export const parseHrv = x => Object.fromEntries(((x && x.hrvSummaries) || []).filter(h => pos(h.lastNightAvg)).map(h => [dateOf(h.calendarDate), h.lastNightAvg]));

// 活動 → 重訓／有氧。太短的不算（誤按、熱身）
const KIND = [["lift", /strength|weight|powerlift/, 10], ["cardio", /run|walk|hik|cycl|bik|swim|ellip|stair|row|cardio|hiit|treadmill|jump_rope/, 20]];
export function kindOf(type, min) { const k = KIND.find(([, re, least]) => re.test(type || "") && min >= least); return k ? k[0] : null; }
export function parseActs(list) {
  return (Array.isArray(list) ? list : (list && list.activityList) || []).map(a => {
    const type = (a.activityType || {}).typeKey || "", min = Math.round((a.duration || 0) / 60);
    return { id: String(a.activityId), d: dateOf(a.startTimeLocal), t: clock(a.startTimeLocal), name: a.activityName || type, type, kind: kindOf(type, min), min,
      kcal: Math.round(a.calories || 0), hr: pos(a.averageHR) && Math.round(a.averageHR),
      sets: (a.summarizedExerciseSets || []).map(s => ({ n: s.subCategory || s.category || "", sets: s.sets || 0, reps: s.reps || 0, kg: Math.round((s.maxWeight || 0) / 100) / 10 })) };
  }).filter(a => a.d);
}
// 活動帶進當天的「重訓／有氧」勾選。每個活動只帶一次，使用者事後取消就不再勾回去。回傳有沒有變動
export function applyActs(acts, dayOf) {
  let n = 0;
  for (const a of acts) {
    if (!a.kind) continue;
    const dd = dayOf(a.d); if ((dd.watch || {})[a.id]) continue;
    (dd.watch ||= {})[a.id] = 1; (dd.act ||= {})[a.kind] = true; n++;
  }
  return n > 0;
}

// 趨勢：把「日期 → 數值」切成要畫的點。一年份改成每 7 天平均，線才看得懂
export function series(of, today, span, addDays) {
  const step = span > 60 ? 7 : 1, out = [];
  for (let i = span - 1; i >= 0; i -= step) {
    const vals = []; for (let j = 0; j < step && i - j >= 0; j++) { const v = of(addDays(today, -(i - j))); if (v != null) vals.push(v); }
    out.push({ d: addDays(today, -i), v: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null });
  }
  return out;
}
