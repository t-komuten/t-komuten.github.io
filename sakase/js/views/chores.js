// 家事タブ: 花の帯 → 今日の家事（主役）→ 記録 → 明日以降
// - 数は「今日は◯つ咲かせました」と、できた数だけを出す（残り件数は出さない）
// - スキップは「今日はお休み」。理由も実行者名も残さない
// - 期限超過に日数は出さない。汚れ段階は言葉の濃さで表す
import { state, currentMember, monthPoints } from "../state.js";
import { renderFlowerBand, renderFlowerPanel } from "../components/flower-band.js";
import { isDueToday, dirtStage, DIRT_WORDS, SLOT_ORDER, slotVisibleNow, currentSlot } from "../domain/cycle.js";
import { flowerState } from "../domain/flower.js";
import { todayStr, addDays, monthOf } from "../domain/date-util.js";
import { recordTask, deleteLog, addShoppingItem } from "../api.js";

let lastRecorded = null; // { log, at } 取り消し用
let lastStageKey = null;

function todayLogs() {
  const t = todayStr();
  return state.logs.filter((l) => l.log_date === t);
}

function logFor(taskId, slot) {
  return todayLogs().find((l) => l.task_id === taskId && l.slot === (slot || ""));
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function renderChores(container, sub) {
  if (sub === "flower") {
    container.innerHTML = `<div id="flower-panel"></div>`;
    renderFlowerPanel(container.querySelector("#flower-panel"));
    return;
  }

  const member = currentMember();
  const today = todayStr();
  const doneCount = todayLogs().filter((l) => l.status === "done").length;
  const fs = flowerState(monthPoints(monthOf(today)), state.settings?.flower_full_points || 8739);
  const prevStageKey = lastStageKey;
  lastStageKey = fs.stage.key;

  const due = state.tasks.filter((t) => t.kind !== "shopping" && isDueToday(t, today));
  const cur = currentSlot();

  // slot セクションを作る: task × slot の行に展開する
  const sections = [];
  for (const slot of SLOT_ORDER) {
    if (!slotVisibleNow(slot)) continue; // まだ表示時刻になっていない時間帯は出さない
    const rows = [];
    for (const task of due) {
      if ((task.slots || []).includes(slot)) rows.push({ task, slot });
    }
    if (rows.length) sections.push({ slot, rows, open: slot === cur });
  }
  const anytime = due.filter((t) => !(t.slots || []).length || (t.slots || []).some((s) => !SLOT_ORDER.includes(s)));
  if (anytime.length) sections.push({ slot: "いつでも", rows: anytime.map((task) => ({ task, slot: (task.slots || [])[0] || "" })), open: true });

  const groupOf = (task) => (task.category === "そうじ" ? "掃除" : "その他家事");
  const renderRow = ({ task, slot }) => {
    const log = logFor(task.id, slot);
    const dirt = dirtStage(task, today);
    const dirtHtml = dirt ? `<span class="dirt dirt-${dirt}">${DIRT_WORDS[dirt]}</span>` : "";
    if (log) {
      const who = log.status === "done" && log.member_name_snapshot
        ? `<span class="row-who">${esc(log.member_name_snapshot)}</span>` : "";
      const label = log.status === "skip" ? "今日はお休み" : "できた";
      return `
        <div class="chore-row done" data-task="${task.id}" data-slot="${esc(slot)}">
          <span class="row-check">✓</span>
          <span class="row-main">
            <span class="row-name">${esc(task.name)}</span>
            <span class="row-meta">${label}${who}</span>
          </span>
          <button class="btn mini ghost" data-detail="${task.id}" type="button">詳細</button>
        </div>`;
    }
    return `
      <div class="chore-row" data-task="${task.id}" data-slot="${esc(slot)}">
        <span class="row-main">
          <span class="row-name">${esc(task.name)}</span>
          <span class="row-meta">${task.points}pt ${dirtHtml}</span>
        </span>
        <button class="btn mini ghost" data-detail="${task.id}" type="button">詳細</button>
        <button class="btn mini primary" data-done="${task.id}" data-slot="${esc(slot)}" type="button">できた</button>
      </div>`;
  };

  const renderSection = (sec) => {
    const groups = ["掃除", "その他家事"].map((g) => {
      const rows = sec.rows.filter((r) => groupOf(r.task) === g);
      if (!rows.length) return "";
      return `<div class="chore-group"><h4>${g}</h4>${rows.map(renderRow).join("")}</div>`;
    }).join("");
    if (sec.open) return `<section class="slot-section open"><h3>${sec.slot}のぶん</h3>${groups}</section>`;
    return `<details class="slot-section"><summary>${sec.slot}のぶん</summary>${groups}</details>`;
  };

  const recent = state.logs.slice(0, 5);
  const upcoming = state.tasks
    .filter((t) => t.kind !== "shopping" && t.cycle_type !== "record" && t.next_due && t.next_due > today)
    .sort((a, b) => (a.next_due < b.next_due ? -1 : 1));

  container.innerHTML = `
    <div id="band"></div>
    <main class="chores">
      <div class="chores-head">
        <h2>今日の家事</h2>
        ${doneCount ? `<p class="done-count">今日は${doneCount}つ咲かせました</p>` : ""}
      </div>
      ${member ? "" : `<p class="warn-note">記録するには、まず名前を選んでください</p>`}
      ${lastRecorded && Date.now() - lastRecorded.at < 15000 ? `
        <div class="undo-bar">
          <span>記録しました</span>
          <button class="btn mini ghost" id="undo-btn" type="button">取り消す</button>
        </div>` : ""}
      ${sections.map(renderSection).join("") || `<p class="note">今日の分はおやすみです</p>`}

      <section class="recent">
        <h3>記録</h3>
        ${recent.length ? recent.map((l) => `
          <div class="recent-row">
            <span>${esc(l.log_date.slice(5).replace("-", "/"))}</span>
            <span class="recent-name">${esc(l.task_name_snapshot)}</span>
            <span>${l.status === "skip" ? "今日はお休み" : l.member_name_snapshot ? esc(l.member_name_snapshot) : "ほかの人"}</span>
            <span>${l.status === "done" && l.points ? `${l.points}pt` : ""}</span>
          </div>`).join("") : `<p class="note">まだ記録がありません</p>`}
        <button class="btn ghost wide" id="to-records" type="button">記録をすべて見る</button>
      </section>

      ${upcoming.length ? `
      <details class="upcoming">
        <summary>明日以降</summary>
        ${upcoming.map((t) => `
          <div class="upcoming-row">
            <span>${esc(t.next_due.slice(5).replace("-", "/"))}</span>
            <span>${esc(t.name)}</span>
          </div>`).join("")}
      </details>` : ""}
    </main>`;

  renderFlowerBand(container.querySelector("#band"), {
    justRecorded: !!lastRecorded && Date.now() - lastRecorded.at < 15000,
    prevStageKey,
  });
  wireChores(container);
}

function wireChores(container) {
  container.querySelectorAll("[data-done]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const task = state.tasks.find((t) => t.id === btn.dataset.done);
      if (!task) return;
      btn.disabled = true;
      try {
        const log = await recordTask(task, btn.dataset.slot || "", "done");
        lastRecorded = { log, at: Date.now() };
        renderChores(container);
      } catch (e) {
        alert(e.message || "記録できませんでした");
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll("[data-detail]").forEach((btn) => {
    btn.addEventListener("click", () => openDetail(btn.dataset.detail));
  });

  const undo = document.getElementById("undo-btn");
  if (undo) undo.addEventListener("click", async () => {
    if (!lastRecorded) return;
    try {
      await deleteLog(lastRecorded.log);
      lastRecorded = null;
      renderChores(container);
    } catch (e) { alert("取り消せませんでした"); }
  });

  const toRecords = document.getElementById("to-records");
  if (toRecords) toRecords.addEventListener("click", () => { location.hash = "#/records"; });
}

/** 家事の詳細シート: 手順・場所・道具 + お休み/ほかの人/備品不足 */
function openDetail(taskId) {
  const task = state.allTasks.find((t) => t.id === taskId);
  if (!task) return;
  const root = document.getElementById("sheet-root");
  const today = todayStr();
  const pendingSlots = (task.slots?.length ? task.slots : [""]).filter((s) => !logFor(task.id, s));
  root.innerHTML = `
    <div class="sheet-backdrop"><div class="sheet">
      <h3>${esc(task.name)}</h3>
      <p class="sheet-note">${esc(task.place || "")}${task.points ? ` ・ ${task.points}pt` : ""}</p>
      ${task.steps?.length ? `<ol class="steps">${task.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
      ${task.tools ? `<p class="sheet-note">道具: ${esc(task.tools)}</p>` : ""}
      <div class="sheet-actions col">
        ${pendingSlots.map((s) => `
          <button class="btn primary" data-act="done" data-slot="${esc(s)}" type="button">できた${s ? `（${esc(s)}）` : ""}</button>
          <button class="btn ghost" data-act="skip" data-slot="${esc(s)}" type="button">今日はお休み${s ? `（${esc(s)}）` : ""}</button>
          <button class="btn ghost" data-act="other" data-slot="${esc(s)}" type="button">ほかの人がやった${s ? `（${esc(s)}）` : ""}</button>
        `).join("")}
        <label class="field">備品が足りないとき
          <span class="inline-row">
            <input id="shortage-name" type="text" placeholder="買い物リストへ追加">
            <button class="btn mini" id="shortage-add" type="button">追加</button>
          </span>
        </label>
        <button class="btn ghost" data-close type="button">閉じる</button>
      </div>
    </div></div>`;

  const close = () => { root.innerHTML = ""; };
  root.querySelector(".sheet-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });
  root.querySelector("[data-close]").addEventListener("click", close);
  root.querySelectorAll("[data-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      try {
        const log = await recordTask(task, btn.dataset.slot || "", btn.dataset.act);
        if (btn.dataset.act === "done") lastRecorded = { log, at: Date.now() };
        close();
        window.dispatchEvent(new CustomEvent("kaji:rerender"));
      } catch (e) { alert(e.message || "記録できませんでした"); }
    });
  });
  document.getElementById("shortage-add").addEventListener("click", async () => {
    const name = document.getElementById("shortage-name").value.trim();
    if (!name) return;
    try {
      await addShoppingItem(name, "備品不足");
      close();
      window.dispatchEvent(new CustomEvent("kaji:rerender"));
    } catch (e) { alert("追加できませんでした"); }
  });
}
