// 日付はすべて Asia/Tokyo 基準で扱う（要件v2）

const TZ = "Asia/Tokyo";

export function todayStr() {
  return dateStr(new Date());
}

/** Date → 'YYYY-MM-DD'（Asia/Tokyo） */
export function dateStr(d) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(d);
  return parts; // en-CA は YYYY-MM-DD 形式
}

export function nowHour() {
  const s = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, hour: "2-digit", hour12: false,
  }).format(new Date());
  return Number(s);
}

/** 'YYYY-MM-DD' をローカル日付として解釈する（UTC ずれ防止のため手組み） */
export function parseDate(s) {
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** a - b の日数（a, b は 'YYYY-MM-DD'） */
export function diffDays(a, b) {
  return Math.round((parseDate(a) - parseDate(b)) / 86400000);
}

export function monthOf(s) {
  return String(s).slice(0, 7); // 'YYYY-MM'
}

export function prevMonth(ym) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(ym) {
  const [y, m] = ym.split("-").map(Number);
  return `${y}年${m}月`;
}
