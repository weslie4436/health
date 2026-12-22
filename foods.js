// 食物資料庫（種子版）。每筆是「一個單位」的營養。
// src: "label" = 抄自包裝營養標示；"est" = 估計值，等拍到標示再換。
// cat: "menu" = 每日固定菜單；"drink" = 飲料；"db" = 其他可搜尋的食物。
// def: 固定菜單的預設份數；max: 一天最多幾份（網頁試算菜單份量時用）。
// p、f、kcal 是預設目標，使用者改過就以紀錄裡的 plans 為準；碳水＝剩下的熱量。kcal 依「重訓日 train／休息日 rest」切換。
// kcalMin: 自動調整不會讓熱量低於這裡；fatFloor: 自動調整時脂肪至少佔總熱量幾成；fatLow: 手動調到更低時提醒。
//   脂肪 15–30% 熱量：Helms、Aragon、Fitschen 2014，J Int Soc Sports Nutr 11:20（備賽期自然健美者的回顧）。自動調整取較保守的 20%。
// waist 是腰圍目標；wake 是固定起床時間（算睡眠用）。
export const TARGETS = { p: 145, f: 60, kcal: { train: 2300, rest: 2100 }, kcalMin: 1700, fatFloor: 0.2, fatLow: 0.15, na: 2000, caf: 300, waist: 89, wake: "08:00", liftDays: 4 };

export const FOODS = [
  { id: "chicken-can", cat: "menu", name: "雞肉罐頭", unit: "罐", def: 1, max: 2, kcal: 214, p: 45.5, f: 3.5, c: 0, na: 735, src: "label", note: "科克蘭 354 g，固形量 3.5 份" },
  { id: "egg", cat: "menu", name: "水煮全蛋", unit: "顆", def: 6, kcal: 72, p: 6.3, f: 4.8, c: 0.4, na: 70, src: "est" },
  { id: "tofu", cat: "db", name: "豆腐", unit: "盒", kcal: 190, p: 20, f: 10, c: 6, na: 10, src: "est", note: "約 300 g，待拍標示" },
  { id: "soymilk", cat: "db", name: "無糖豆漿", unit: "500 mL", kcal: 165, p: 17, f: 9, c: 5, na: 100, src: "est" },
  { id: "rice", cat: "menu", name: "白飯＋紫米", unit: "碗", def: 3, defBy: { train: 3, rest: 2 }, kcal: 280, p: 5, f: 0.5, c: 62, na: 4, src: "est", note: "一碗約 200 g" },
  { id: "sweet-potato", cat: "menu", name: "夯地瓜", unit: "條", def: 1, kcal: 240, p: 2.5, f: 0.4, c: 56, na: 60, src: "est", note: "7-11，待拍標示" },
  { id: "veg-mix", cat: "menu", name: "冷凍綜合蔬菜", unit: "250 g", def: 1, kcal: 80, p: 5.4, f: 0.6, c: 13.4, na: 73, src: "label", note: "科克蘭 2.49 kg" },
  { id: "greek-yogurt", cat: "menu", name: "質立希臘優格（原味）", unit: "100 g", def: 1, max: 2, kcal: 116, p: 8, f: 3.3, c: 13.5, na: 65, src: "label", note: "比菲多 800 g 一桶，整桶蛋白質 64 g" },
  { id: "walnut", cat: "menu", name: "原味核桃", unit: "30 g", def: 1, kcal: 208, p: 4.6, f: 19.8, c: 4.1, na: 0, src: "label", note: "科克蘭 1.36 kg，每 100 g 693 大卡" },
  { id: "olive-oil", cat: "db", name: "橄欖油", unit: "湯匙", kcal: 124, p: 0, f: 14, c: 0, na: 0, src: "est" },
  { id: "tomato", cat: "db", name: "小番茄", unit: "150 g", kcal: 50, p: 1.4, f: 0.3, c: 10, na: 10, src: "est" },
  { id: "fruit", cat: "db", name: "水果", unit: "份", kcal: 105, p: 1.3, f: 0.4, c: 27, na: 1, src: "est", note: "以一根香蕉計" },

  { id: "monster-lc", cat: "drink", name: "白魔爪（超越）", unit: "罐", def: 1, kcal: 11, p: 0, f: 0, c: 2.8, na: 284, caf: 114, src: "label", note: "355 mL；咖啡因量仍是估計" },
  { id: "mcd-black", cat: "drink", name: "麥當勞黑咖啡", unit: "杯", def: 1, kcal: 20, p: 0, f: 0, c: 1, na: 5, caf: 120, src: "est", note: "熱量依官網約 15–25；咖啡因查不到，先用估計" },
  { id: "coke-zero", cat: "drink", name: "零卡可樂", unit: "罐", def: 1, kcal: 0, p: 0, f: 0, c: 0, na: 40, caf: 33, src: "est", note: "待拍標示" },

  // cat "out" = 常吃外食，搜尋時排最前面。全部是估計值，店家有公布標示再換。
  { id: "out-steak", cat: "out", name: "厚切牛排（不加醬）", unit: "份", kcal: 480, p: 45, f: 32, c: 2, na: 400, src: "est", note: "以熟重約 180 g 估" },
  { id: "out-beef-noodle", cat: "out", name: "紅燒牛肉麵", unit: "碗", kcal: 650, p: 38, f: 22, c: 75, na: 2600, src: "est", note: "湯喝完的鈉；少喝湯約減半" },
  { id: "out-shrimp-rice", cat: "out", name: "蝦仁蛋炒飯", unit: "份", kcal: 720, p: 26, f: 26, c: 95, na: 1500, src: "est" },
  { id: "out-shrimp-rice-brown", cat: "out", name: "蝦仁蛋炒飯（糙米）", unit: "份", kcal: 700, p: 27, f: 26, c: 90, na: 1500, src: "est" },
  { id: "brown-rice", cat: "out", name: "糙米飯", unit: "碗", kcal: 270, p: 6, f: 2, c: 57, na: 4, src: "est" },
  { id: "salmon-box", cat: "out", name: "viebox 雙鮭魚餐盒", unit: "盒", kcal: 620, p: 46, f: 32, c: 30, na: 900, src: "est", note: "只知鮭魚 200 g，其餘待補" },
  { id: "cucumber", cat: "db", name: "小黃瓜", unit: "條", kcal: 15, p: 0.9, f: 0.2, c: 2.6, na: 5, src: "est" },
  { id: "tea-egg", cat: "db", name: "茶葉蛋", unit: "顆", kcal: 75, p: 6.5, f: 5, c: 1, na: 190, src: "est", note: "7-11，待拍標示" },
  { id: "egg-white", cat: "db", name: "蛋白", unit: "顆", kcal: 17, p: 3.6, f: 0, c: 0.2, na: 55, src: "est" },
  { id: "chicken-breast", cat: "db", name: "雞胸肉", unit: "100 g", kcal: 117, p: 23, f: 2, c: 0, na: 60, src: "est" },
  { id: "salmon", cat: "db", name: "鮭魚", unit: "100 g", kcal: 208, p: 20, f: 13.5, c: 0, na: 60, src: "est" },
  { id: "white-rice", cat: "db", name: "白飯", unit: "碗", kcal: 280, p: 5, f: 0.5, c: 62, na: 4, src: "est" },
  { id: "banana", cat: "db", name: "香蕉", unit: "根", kcal: 105, p: 1.3, f: 0.4, c: 27, na: 1, src: "est" },
  { id: "apple", cat: "db", name: "蘋果", unit: "顆", kcal: 95, p: 0.5, f: 0.3, c: 25, na: 2, src: "est" },
  { id: "guava", cat: "db", name: "芭樂", unit: "半顆", kcal: 60, p: 1.2, f: 0.2, c: 15, na: 5, src: "est" }
];

export const LIFTS = ["槓鈴臥推", "啞鈴肩推", "背部器械", "腿推機", "器械捲腹"];
