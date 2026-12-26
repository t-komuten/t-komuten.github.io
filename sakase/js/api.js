// DB への書き込み操作（記録・修正・買い物・設定）
// 過去記録の修正ルール（要件v2）:
//   * 修正したら ポイント・汚れ段階・次回予定日 を、修正後のログ全体から一貫して再計算する
//     （ポイントと花はログのスナップショット集計なので自動で一致する。
//      汚れ段階は next_due から都度計算。残る next_due を recomputeNextDue で必ず再計算する）
//   * 実施者の訂正だけではポイント総量を変えない（points は触らない）
import { supabase } from "./supabase-client.js";
import { state, loadHouseholdData } from "./state.js";
import { recomputeNextDue } from "./domain/cycle.js";
import { todayStr } from "./domain/date-util.js";

const hid = () => state.household.id;

function memberById(id) {
  return state.allMembers.find((m) => m.id === id) || null;
}

/** ログ変更後に、その家事の next_due をログ全体から再計算して保存する */
export async function recalcTask(taskId) {
  const task = state.allTasks.find((t) => t.id === taskId);
  if (!task) return;
  const { data, error } = await supabase
    .from("logs").select("task_id, log_date")
    .eq("household_id", hid()).eq("task_id", taskId);
  if (error) throw error;
  const nd = recomputeNextDue(task, data);
  if (nd !== null && nd !== task.next_due) {
    const { error: upErr } = await supabase
      .from("tasks").update({ next_due: nd }).eq("id", taskId);
    if (upErr) throw upErr;
  }
}

/**
 * 家事の記録。
 * kind: 'done'（家族が実施） | 'skip'（今日はお休み。名前を残さない） | 'other'（ほかの人がやった。0pt）
 */
export async function recordTask(task, slot, kind) {
  const member = kind === "done" ? memberById(state.currentMemberId) : null;
  if (kind === "done" && !member) throw new Error("まず名前を選んでください");
  const row = {
    household_id: hid(),
    task_id: task.id,
    member_id: member?.id ?? null,
    log_date: todayStr(),
    slot: slot || "",
    status: kind === "skip" ? "skip" : "done",
    task_name_snapshot: task.name,
    member_name_snapshot: member?.name ?? null,
    unit_points_snapshot: task.points,
    points: kind === "done" ? task.points : 0,
  };
  const { data, error } = await supabase.from("logs").insert(row).select().single();
  if (error) {
    if (error.code === "23505") throw new Error("この分はもう記録されています");
    throw error;
  }
  // 買い物トリップの完了は「全 slot 処理」= トリップ終了と同時に扱う
  if (task.kind === "shopping" && kind !== "skip") {
    await finishTripInternal(member);
  }
  if (task.kind === "shopping" && kind === "skip") {
    await cancelTripInternal();
  }
  await recalcTask(task.id);
  await loadHouseholdData();
  return data;
}

/** 記録の取り消し（直後の取り消し・過去6日の修正の両方で使う） */
export async function deleteLog(log) {
  const { error } = await supabase.from("logs").delete().eq("id", log.id);
  if (error) throw error;
  await recalcTask(log.task_id);
  await loadHouseholdData();
}

/**
 * 実施者の訂正。ポイント総量は変えない（points には触らない）。
 * memberId が null のときは「ほかの人がやった」への訂正（スナップショット名は消す）。
 */
export async function updateLogMember(log, memberId) {
  const member = memberId ? memberById(memberId) : null;
  const { error } = await supabase.from("logs")
    .update({ member_id: member?.id ?? null, member_name_snapshot: member?.name ?? null })
    .eq("id", log.id);
  if (error) throw error;
  await loadHouseholdData();
}

/** あとから記録を追加（過去6日分まで。旧 addLog の移植） */
export async function addBackfillLog(task, date, slot, memberId) {
  const member = memberId ? memberById(memberId) : null;
  const row = {
    household_id: hid(),
    task_id: task.id,
    member_id: member?.id ?? null,
    log_date: date,
    slot: slot || "",
    status: "done",
    task_name_snapshot: task.name,
    member_name_snapshot: member?.name ?? null,
    unit_points_snapshot: task.points,
    points: member ? task.points : 0,
  };
  const { error } = await supabase.from("logs").insert(row);
  if (error) {
    if (error.code === "23505") throw new Error("その分はもう記録されています");
    throw error;
  }
  await recalcTask(task.id);
  await loadHouseholdData();
}

// ---------------- 買い物 ----------------

export async function addShoppingItem(name, memo = "") {
  const trip = state.tasks.find((t) => t.kind === "shopping");
  const { error } = await supabase.from("shopping_items")
    .insert({ household_id: hid(), name, memo, trip_task_id: trip?.id ?? null });
  if (error) throw error;
  await loadHouseholdData();
}

export async function toggleShoppingItem(item) {
  const { error } = await supabase.from("shopping_items")
    .update({ purchased: !item.purchased }).eq("id", item.id);
  if (error) throw error;
  await loadHouseholdData();
}

export async function deleteShoppingItem(item) {
  const { error } = await supabase.from("shopping_items").delete().eq("id", item.id);
  if (error) throw error;
  await loadHouseholdData();
}

export async function addFrequentItem(name) {
  const { error } = await supabase.from("frequent_items")
    .insert({ household_id: hid(), name, sort_order: state.frequentItems.length + 1 });
  if (error) throw error;
  await loadHouseholdData();
}

export async function deleteFrequentItem(item) {
  const { error } = await supabase.from("frequent_items").delete().eq("id", item.id);
  if (error) throw error;
  await loadHouseholdData();
}

/** 買い物トリップ開始: 「買い物」タスク（300pt・kind=shopping）を生成し、全品目を紐付ける */
export async function startTrip() {
  const { data, error } = await supabase.from("tasks").insert({
    household_id: hid(),
    name: "買い物",
    category: "買い物",
    cycle_type: "once",
    slots: [],
    points: 300,
    steps: ["リストのものを買う"],
    kind: "shopping",
    next_due: todayStr(),
  }).select().single();
  if (error) throw error;
  const { error: upErr } = await supabase.from("shopping_items")
    .update({ trip_task_id: data.id }).eq("household_id", hid());
  if (upErr) throw upErr;
  await loadHouseholdData();
  return data;
}

/** トリップ終了（recordTask から呼ばれる内部処理）: 買えた品を記録して消し込み、残りは持ち越し */
async function finishTripInternal(member) {
  const tripTask = state.tasks.find((t) => t.kind === "shopping");
  if (!tripTask) return;
  const bought = state.shoppingItems.filter((i) => i.purchased);
  const { error } = await supabase.from("shopping_trips").insert({
    household_id: hid(),
    trip_date: todayStr(),
    member_id: member?.id ?? null,
    member_name_snapshot: member?.name ?? null,
    items: bought.map((i) => i.name),
    points: tripTask.points,
  });
  if (error) throw error;
  for (const item of bought) {
    await supabase.from("shopping_items").delete().eq("id", item.id);
  }
  await supabase.from("shopping_items")
    .update({ trip_task_id: null }).eq("household_id", hid());
  await supabase.from("tasks")
    .update({ archived_at: new Date().toISOString() }).eq("id", tripTask.id);
}

/** トリップ中止: 品目はリストに戻り、タスクはアーカイブ（ポイントは付かない） */
async function cancelTripInternal() {
  const tripTask = state.tasks.find((t) => t.kind === "shopping");
  if (!tripTask) return;
  await supabase.from("shopping_items")
    .update({ trip_task_id: null, purchased: false }).eq("household_id", hid());
  await supabase.from("tasks")
    .update({ archived_at: new Date().toISOString() }).eq("id", tripTask.id);
}

/** トリップをやめる（買い物画面のボタンから） */
export async function cancelTrip() {
  await cancelTripInternal();
  await loadHouseholdData();
}

// ---------------- 設定（管理操作） ----------------

export async function saveTask(taskId, patch) {
  const { error } = await supabase.from("tasks").update(patch).eq("id", taskId);
  if (error) throw error;
  await loadHouseholdData();
}

export async function addTask(patch) {
  const { data, error } = await supabase.from("tasks")
    .insert({ household_id: hid(), next_due: todayStr(), ...patch })
    .select().single();
  if (error) throw error;
  await loadHouseholdData();
  return data;
}

export async function archiveTask(taskId) {
  const { error } = await supabase.from("tasks")
    .update({ archived_at: new Date().toISOString() }).eq("id", taskId);
  if (error) throw error;
  await loadHouseholdData();
}

export async function addMember(name) {
  const { error } = await supabase.from("members")
    .insert({ household_id: hid(), name, sort_order: state.allMembers.length + 1 });
  if (error) throw error;
  await loadHouseholdData();
}

export async function renameMember(memberId, name) {
  const { error } = await supabase.from("members").update({ name }).eq("id", memberId);
  if (error) throw error;
  await loadHouseholdData();
}

/** メンバーを外す = 「表示しない」（論理削除。過去の記録と花は残る） */
export async function hideMember(memberId) {
  const { error } = await supabase.from("members")
    .update({ archived_at: new Date().toISOString() }).eq("id", memberId);
  if (error) throw error;
  await loadHouseholdData();
}

export async function setMemberPin(memberId, pinHash) {
  const { error } = await supabase.from("members")
    .update({ pin_hash: pinHash }).eq("id", memberId);
  if (error) throw error;
  await loadHouseholdData();
}

export async function setAdminPinHash(pinHash) {
  const { error } = await supabase.from("household_settings")
    .update({ admin_pin_hash: pinHash }).eq("household_id", hid());
  if (error) throw error;
  await loadHouseholdData();
}
