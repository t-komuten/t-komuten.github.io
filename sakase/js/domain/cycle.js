// 周期・次回予定日・汚れ段階・時間帯表示のドメインロジック
// 旧PWA版（Code.gs）の振る舞いを正として移植したもの。
import { parseDate, addDays, diffDays, todayStr, nowHour } from "./date-util.js";

function fmt(d) {
  const pad = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * from の翌日以降で、周期に合う最初の日を返す（旧 nextDue_ の移植）。
 * record は from そのもの（周期を持たない）、once は null。
 */
export function nextDue(task, fromStr) {
  if (task.cycle_type === "record") return fromStr;
  if (task.cycle_type === "once") return null;
  const val = String(task.cycle_value || "");
  let d = parseDate(fromStr);
  d.setDate(d.getDate() + 1);
  for (let i = 0; i < 370; i++) {
    const dow = d.getDay();
    if (task.cycle_type === "daily") return fmt(d);
    if (task.cycle_type === "interval") {
      if (i === Number(val) - 1) return fmt(d);
    }
    if (task.cycle_type === "weekday") {
      if (val.split(",").map(Number).includes(dow)) return fmt(d);
    }
    if (task.cycle_type === "nth_weekday") {
      const [wd, nths] = val.split(":");
      const nth = Math.ceil(d.getDate() / 7);
      if (dow === Number(wd) && nths.split(",").map(Number).includes(nth)) return fmt(d);
    }
    d.setDate(d.getDate() + 1);
  }
  return fmt(d);
}

/**
 * ログ全体から task の next_due を一貫して再計算する（旧 recomputeNextDue_ の移植）。
 * - record / shopping は周期を持たないので対象外（null を返す = 変更なし）
 * - ログが無くなったら「今日やる」に戻す
 * - 最新の記録日に全 slot 分の処理が済んでいなければ、その日がまだ予定日
 *   （slot の一部だけ完了では next_due は進まない）
 */
export function recomputeNextDue(task, logsForTask) {
  if (task.cycle_type === "record" || task.kind === "shopping") return null;
  const mine = logsForTask.filter((l) => l.task_id === task.id);
  if (!mine.length) return todayStr();
  const latest = mine.map((l) => l.log_date).sort().pop();
  const slots = task.slots || [];
  const onLatest = mine.filter((l) => l.log_date === latest).length;
  if (slots.length > 1 && onLatest < slots.length) return latest;
  return nextDue(task, latest);
}

/** 今日やるべき家事か（record は常時、周期ものは next_due が今日以前） */
export function isDueToday(task, today = todayStr()) {
  if (task.archived_at) return false;
  if (task.cycle_type === "record") return true;
  if (!task.next_due) return task.cycle_type === "once";
  return task.next_due <= today;
}

/**
 * 汚れ段階（掃除カテゴリ=「そうじ」のみ・保存せず都度計算。旧 state_ の移植）
 * diff = 今日 - next_due。段階 1: きれい / 2: そろそろ / 3: やるとすっきり
 * ※ 期限超過の日数は画面に出さない（責めない設計）。ここでは段階だけを返す。
 */
export function dirtStage(task, today = todayStr()) {
  if (task.category !== "そうじ" || !task.next_due) return 0;
  const diff = diffDays(today, task.next_due);
  return diff >= 3 ? 3 : diff >= 1 ? 2 : 1;
}

export const DIRT_WORDS = { 1: "きれい", 2: "そろそろ", 3: "やるとすっきり" };

// 時間帯の並びと表示開始時刻（PWA版の表示制御: 昼11時・夕15時・夜17時以降に表示）
export const SLOT_ORDER = ["朝", "昼", "夕方", "夜"];
const SLOT_SHOW_FROM = { 朝: 0, 昼: 11, 夕方: 15, 夜: 17 };

/** その slot を今の時刻で表示してよいか（個数slot等は常時表示） */
export function slotVisibleNow(slot, hour = nowHour()) {
  const from = SLOT_SHOW_FROM[slot];
  return from === undefined || hour >= from;
}

/** 現在の時間帯（開いて見せる slot）。個数slotの家事は null */
export function currentSlot(hour = nowHour()) {
  if (hour >= 17) return "夜";
  if (hour >= 15) return "夕方";
  if (hour >= 11) return "昼";
  return "朝";
}
