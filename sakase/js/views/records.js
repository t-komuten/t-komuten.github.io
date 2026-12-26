// 記録（すべて見る）と精算: 月単位のページに「実施履歴」と「その月の精算」を上下に置く。
// - 精算はログのスナップショット値の月別合計（1pt = 1円）。マスター単価を編集しても変わらない
// - 並び順はメンバーの登録順で固定。順位付け・割合・グラフ・先月比較は置かない
// - 過去6日分の記録は修正できる（実施者の訂正・削除・あとから追加）。
//   訂正ではポイント総量を変えない。削除・追加では next_due を再計算する（api 側）
import { supabase } from "../supabase-client.js";
import { state } from "../state.js";
import { monthOf, todayStr, addDays, diffDays, monthLabel } from "../domain/date-util.js";
import { deleteLog, updateLogMember, addBackfillLog } from "../api.js";
import { requireAdminPin } from "../components/pin-sheet.js";

let viewMonth = monthOf(todayStr());
let monthLogs = null; // 表示中の月のログ（オンデマンド取得）

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function fetchMonthLogs(ym) {
  const from = `${ym}-01`;
  const to = addDays(`${ym}-28`, 4); // 月末を安全にカバー
  const { data, error } = await supabase.from("logs")
    .select("*").eq("household_id", state.household.id)
    .gte("log_date", from).lte("log_date", to > `${ym}-31` ? `${ym}-31` : to)
    .order("log_date", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return data.filter((l) => monthOf(l.log_date) === ym);
}

function editable(log) {
  const d = diffDays(todayStr(), log.log_date);
  return d >= 0 && d <= 6;
}

export async function renderRecords(container) {
  container.innerHTML = `<main class="records"><p class="note">読み込み中…</p></main>`;
  monthLogs = await fetchMonthLogs(viewMonth);
  const ym = viewMonth;
  const isCurrentMonth = ym === monthOf(todayStr());

  // 精算: メンバー登録順に、done ログのスナップショット合計
  const totals = new Map();
  for (const l of monthLogs) {
    if (l.status !== "done" || !l.member_id) continue;
    totals.set(l.member_id, (totals.get(l.member_id) || 0) + (l.points || 0));
  }
  const settlementRows = state.allMembers
    .filter((m) => totals.has(m.id))
    .map((m) => ({ name: m.name, pt: totals.get(m.id) }));

  container.innerHTML = `
    <main class="records">
      <div class="month-nav">
        <button class="btn mini ghost" id="month-prev" type="button">← 前の月</button>
        <h2>${monthLabel(ym)}</h2>
        <button class="btn mini ghost" id="month-next" type="button" ${isCurrentMonth ? "disabled" : ""}>次の月 →</button>
      </div>

      <section class="history">
        ${monthLogs.length ? monthLogs.map((l) => `
          <div class="history-row">
            <span class="h-date">${esc(l.log_date.slice(5).replace("-", "/"))}</span>
            <span class="h-name">${esc(l.task_name_snapshot)}${l.slot ? `<small> ${esc(l.slot)}</small>` : ""}</span>
            <span class="h-who">${l.status === "skip" ? "今日はお休み" : l.member_name_snapshot ? esc(l.member_name_snapshot) : "ほかの人"}</span>
            <span class="h-pt">${l.status === "done" && l.points ? `${l.points}pt` : ""}</span>
            ${editable(l) ? `<button class="btn mini ghost" data-fix="${l.id}" type="button">直す</button>` : ""}
          </div>`).join("") : `<p class="note">この月の記録はまだありません</p>`}
      </section>

      ${isCurrentMonth ? `
      <details class="backfill">
        <summary>あとから記録を追加する（過去6日分）</summary>
        <label class="field">日付 <input id="bf-date" type="date" min="${addDays(todayStr(), -6)}" max="${todayStr()}" value="${todayStr()}"></label>
        <label class="field">家事
          <select id="bf-task">
            ${state.tasks.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}
          </select>
        </label>
        <label class="field">時間帯
          <select id="bf-slot"><option value="">（なし）</option></select>
        </label>
        <label class="field">やった人
          <select id="bf-member">
            ${state.members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join("")}
            <option value="">ほかの人</option>
          </select>
        </label>
        <p class="error" id="bf-error" hidden></p>
        <button class="btn primary" id="bf-add" type="button">追加する</button>
      </details>` : ""}

      <section class="settlement">
        <h3>${monthLabel(ym)}の精算</h3>
        <p class="note">1pt = 1円で計算しています</p>
        ${settlementRows.length ? settlementRows.map((r) => `
          <div class="settle-row">
            <span>${esc(r.name)}</span>
            <span>${r.pt} pt</span>
            <span class="settle-yen">${r.pt.toLocaleString()} 円</span>
          </div>`).join("") : `<p class="note">この月の精算はまだありません</p>`}
      </section>
    </main>`;

  document.getElementById("month-prev").addEventListener("click", async () => {
    const [y, m] = viewMonth.split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    renderRecords(container);
  });
  const nextBtn = document.getElementById("month-next");
  if (nextBtn) nextBtn.addEventListener("click", async () => {
    const [y, m] = viewMonth.split("-").map(Number);
    const d = new Date(y, m, 1);
    viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    renderRecords(container);
  });

  container.querySelectorAll("[data-fix]").forEach((btn) => {
    btn.addEventListener("click", () => openFixSheet(btn.dataset.fix, container));
  });

  const bfTask = document.getElementById("bf-task");
  if (bfTask) {
    const syncSlots = () => {
      const task = state.tasks.find((t) => t.id === bfTask.value);
      const sel = document.getElementById("bf-slot");
      sel.innerHTML = `<option value="">（なし）</option>` +
        (task?.slots || []).map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
    };
    bfTask.addEventListener("change", syncSlots);
    syncSlots();
    document.getElementById("bf-add").addEventListener("click", async () => {
      const err = document.getElementById("bf-error");
      err.hidden = true;
      const task = state.tasks.find((t) => t.id === bfTask.value);
      try {
        if (!(await requireAdminPin("過去の記録の追加"))) return;
        await addBackfillLog(
          task,
          document.getElementById("bf-date").value,
          document.getElementById("bf-slot").value,
          document.getElementById("bf-member").value || null
        );
        renderRecords(container);
      } catch (e) {
        err.hidden = false;
        err.textContent = e.message || "追加できませんでした";
      }
    });
  }
}

/** 修正シート: 実施者の訂正（ポイントは変えない）と削除（再計算つき） */
function openFixSheet(logId, container) {
  const log = monthLogs.find((l) => l.id === logId);
  if (!log) return;
  const root = document.getElementById("sheet-root");
  root.innerHTML = `
    <div class="sheet-backdrop"><div class="sheet">
      <h3>${esc(log.task_name_snapshot)}</h3>
      <p class="sheet-note">${esc(log.log_date)}${log.slot ? ` ・ ${esc(log.slot)}` : ""}</p>
      ${log.status === "done" ? `
      <label class="field">やった人
        <select id="fix-member">
          ${state.members.map((m) => `<option value="${m.id}" ${m.id === log.member_id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}
          <option value="" ${!log.member_id ? "selected" : ""}>ほかの人</option>
        </select>
      </label>
      <p class="note">やった人を直しても、ポイントの合計は変わりません</p>
      <button class="btn primary wide" id="fix-save" type="button">直す</button>` : `
      <p class="note">「今日はお休み」の記録です</p>`}
      <button class="btn danger-ghost wide" id="fix-delete" type="button">この記録を消す</button>
      <button class="btn ghost wide" data-close type="button">閉じる</button>
    </div></div>`;
  const close = () => { root.innerHTML = ""; };
  root.querySelector(".sheet-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });
  root.querySelector("[data-close]").addEventListener("click", close);
  const save = document.getElementById("fix-save");
  if (save) save.addEventListener("click", async () => {
    if (!(await requireAdminPin("過去の記録の修正"))) return;
    try {
      await updateLogMember(log, document.getElementById("fix-member").value || null);
      close();
      renderRecords(container);
    } catch (e) { alert("直せませんでした"); }
  });
  document.getElementById("fix-delete").addEventListener("click", async () => {
    if (!(await requireAdminPin("過去の記録の修正"))) return;
    try {
      await deleteLog(log);
      close();
      renderRecords(container);
    } catch (e) { alert("消せませんでした"); }
  });
}
