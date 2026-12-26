// アプリ全体の状態: セッション・世帯・現在メンバー・世帯データの読み込み
import { supabase } from "./supabase-client.js";
import { todayStr, monthOf, prevMonth } from "./domain/date-util.js";

const LS_MEMBER = "kaji.memberId";
const LS_HOUSEHOLD = "kaji.householdId";
const LS_ADDHOME_DONE = "kaji.addHomeDone";

export const state = {
  user: null,          // auth ユーザー
  access: null,        // 自分の household_access 行
  household: null,     // households 行
  settings: null,      // household_settings 行
  members: [],         // 表示中メンバー（archived 除外）
  allMembers: [],      // アーカイブ含む
  tasks: [],           // アーカイブ除外のタスク
  allTasks: [],
  logs: [],            // 直近ぶん（今日・今月・先月・過去6日の修正に必要な範囲）
  shoppingItems: [],
  frequentItems: [],
  trips: [],
  currentMemberId: localStorage.getItem(LS_MEMBER) || null,
};

export function currentMember() {
  return state.members.find((m) => m.id === state.currentMemberId) || null;
}

export function setCurrentMember(id) {
  state.currentMemberId = id;
  if (id) localStorage.setItem(LS_MEMBER, id);
  else localStorage.removeItem(LS_MEMBER);
}

export function addHomeDone() {
  return localStorage.getItem(LS_ADDHOME_DONE) === "1";
}
export function markAddHomeDone() {
  localStorage.setItem(LS_ADDHOME_DONE, "1");
}

export function isAdmin() {
  return state.access?.role === "admin";
}

/** セッションを確保する（無ければ匿名認証で作る） */
export async function ensureSession() {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    state.user = data.session.user;
    return state.user;
  }
  const { data: anon, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  state.user = anon.user;
  return state.user;
}

/** 自分が参加している世帯を解決する。無ければ false */
export async function resolveHousehold() {
  const savedId = localStorage.getItem(LS_HOUSEHOLD);
  const { data, error } = await supabase
    .from("household_access")
    .select("*, households(*)")
    .eq("user_id", state.user.id)
    .is("revoked_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  if (!data?.length) {
    state.access = null;
    state.household = null;
    return false;
  }
  const row = data.find((r) => r.household_id === savedId) || data[0];
  state.access = row;
  state.household = row.households;
  localStorage.setItem(LS_HOUSEHOLD, row.household_id);
  return true;
}

/** 世帯データをまとめて読み込む */
export async function loadHouseholdData() {
  const hid = state.household.id;
  const today = todayStr();
  const ym = monthOf(today);
  const from = prevMonth(ym) + "-01"; // 先月の頭から（先月の花・精算に必要）

  const [members, tasks, settings, logs, items, freq, trips] = await Promise.all([
    supabase.from("members").select("*").eq("household_id", hid).order("sort_order"),
    supabase.from("tasks").select("*").eq("household_id", hid).order("created_at"),
    supabase.from("household_settings").select("*").eq("household_id", hid).single(),
    supabase.from("logs").select("*").eq("household_id", hid)
      .gte("log_date", from).order("log_date", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("shopping_items").select("*").eq("household_id", hid).order("created_at"),
    supabase.from("frequent_items").select("*").eq("household_id", hid).is("archived_at", null).order("sort_order"),
    supabase.from("shopping_trips").select("*").eq("household_id", hid)
      .order("trip_date", { ascending: false }).limit(10),
  ]);
  for (const r of [members, tasks, settings, logs, items, freq, trips]) {
    if (r.error) throw r.error;
  }
  state.allMembers = members.data;
  state.members = members.data.filter((m) => !m.archived_at);
  state.allTasks = tasks.data;
  state.tasks = tasks.data.filter((t) => !t.archived_at);
  state.settings = settings.data;
  state.logs = logs.data;
  state.shoppingItems = items.data;
  state.frequentItems = freq.data;
  state.trips = trips.data;
  if (state.currentMemberId && !state.members.some((m) => m.id === state.currentMemberId)) {
    setCurrentMember(null);
  }
}

/** 指定月のログ（読み込み済み範囲から） */
export function logsOfMonth(ym) {
  return state.logs.filter((l) => monthOf(l.log_date) === ym);
}

/** 月の家族合計ポイント（花の育成用。done のスナップショット合計） */
export function monthPoints(ym) {
  return logsOfMonth(ym)
    .filter((l) => l.status === "done")
    .reduce((sum, l) => sum + (l.points || 0), 0);
}
