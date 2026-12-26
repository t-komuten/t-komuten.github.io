// 設定タブ: 「家事」「家族」「この端末」の3区分。
// 管理操作（マスター編集・メンバー編集・招待・失効・過去ログ修正）は管理者PIN必須。
// 管理者でない端末には操作そのものを出さず、一文だけを添える。
// 破壊的な初期化操作は置かない。
import { supabase, sha256Hex } from "../supabase-client.js";
import { state, currentMember, isAdmin } from "../state.js";
import { requireAdminPin } from "../components/pin-sheet.js";
import { saveTask, addTask, archiveTask, addMember, renameMember, hideMember, setMemberPin } from "../api.js";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const CATEGORIES = ["そうじ", "せんたく", "りょうり・かたづけ", "やさい切り", "その他"];
const CYCLES = [
  ["record", "やったら記録"],
  ["daily", "毎日"],
  ["weekday", "曜日（例: 2,5 = 火・金）"],
  ["nth_weekday", "第n曜日（例: 4:1,3 = 第1・3木曜）"],
  ["interval", "間隔（日数）"],
];

export async function renderSettings(container) {
  const admin = isAdmin();
  const me = currentMember();

  let accessRows = [];
  if (admin) {
    const { data } = await supabase.from("household_access")
      .select("*").eq("household_id", state.household.id).order("created_at");
    accessRows = data || [];
  }

  container.innerHTML = `
    <main class="settings">
      <section class="set-block">
        <h2>家事</h2>
        ${admin ? `
          <div class="set-list">
            ${state.allTasks.filter((t) => t.kind !== "shopping").map((t) => `
              <div class="set-row">
                <span class="${t.archived_at ? "archived" : ""}">${esc(t.name)}<small> ${t.points}pt</small></span>
                <button class="btn mini ghost" data-edit-task="${t.id}" type="button">編集</button>
              </div>`).join("")}
          </div>
          <button class="btn wide" id="add-task" type="button">家事を追加</button>
        ` : `<p class="note">家事の追加・編集は管理者ができます</p>`}
      </section>

      <section class="set-block">
        <h2>家族</h2>
        <div class="set-list">
          ${state.allMembers.map((m) => `
            <div class="set-row">
              <span class="${m.archived_at ? "archived" : ""}">${esc(m.name)}${m.archived_at ? "<small> （表示しない）</small>" : ""}</span>
              ${admin && !m.archived_at ? `
                <span>
                  <button class="btn mini ghost" data-rename="${m.id}" type="button">名前</button>
                  <button class="btn mini ghost" data-hide="${m.id}" type="button">表示しない</button>
                </span>` : ""}
            </div>`).join("")}
        </div>
        ${admin ? `
          <form id="add-member-form" class="add-row">
            <input id="add-member-name" type="text" placeholder="家族の名前" autocomplete="off">
            <button class="btn" type="submit">追加</button>
          </form>

          <h3>端末をつなぐ</h3>
          <p class="note">招待コードは使い切り・期限つき（7日）です。家族の端末で入れてください</p>
          <button class="btn wide" id="issue-invite" type="button">招待コードを発行</button>
          <p class="invite-code" id="invite-out" hidden></p>

          <h3>つながっている端末</h3>
          <div class="set-list">
            ${accessRows.map((a) => `
              <div class="set-row">
                <span>${a.role === "admin" ? "管理者" : "家族の端末"}<small> ${esc(String(a.created_at).slice(0, 10))}〜</small>${a.revoked_at ? "<small> （失効済み）</small>" : ""}</span>
                ${!a.revoked_at && a.user_id !== state.user.id ? `
                  <span>
                    <button class="btn mini ghost" data-role="${a.id}" data-to="${a.role === "admin" ? "member" : "admin"}" type="button">${a.role === "admin" ? "家族にする" : "管理者にする"}</button>
                    <button class="btn mini ghost" data-revoke="${a.id}" type="button">失効</button>
                  </span>` : a.user_id === state.user.id ? "<small>この端末</small>" : ""}
              </div>`).join("")}
          </div>
        ` : `<p class="note">家族の追加・端末の管理は管理者ができます</p>`}
      </section>

      <section class="set-block">
        <h2>この端末</h2>
        <div class="set-list">
          <div class="set-row">
            <span>いまの名前: <strong>${me ? esc(me.name) : "（未選択）"}</strong></span>
            <button class="btn mini ghost" id="switch-name" type="button">切り替え</button>
          </div>
          <div class="set-row">
            <span>自分のPIN（任意）</span>
            <button class="btn mini ghost" id="my-pin" type="button">${me?.pin_hash ? "変更・外す" : "設定する"}</button>
          </div>
          <div class="set-row">
            <span>参加の状態: ${admin ? "管理者" : "家族の端末"}</span>
          </div>
          <div class="set-row">
            <span>ホーム画面に追加</span>
            <button class="btn mini ghost" id="to-addhome" type="button">案内を見る</button>
          </div>
          ${state.user && !state.user.is_anonymous ? `
          <div class="set-row">
            <span>管理者ログイン中</span>
            <button class="btn mini ghost" id="sign-out" type="button">ログアウト</button>
          </div>` : ""}
        </div>
      </section>
    </main>`;

  wireSettings(container, admin);
}

function wireSettings(container, admin) {
  document.getElementById("switch-name").addEventListener("click", () => { location.hash = "#/name"; });
  document.getElementById("to-addhome").addEventListener("click", () => { location.hash = "#/add-home"; });
  const signOut = document.getElementById("sign-out");
  if (signOut) signOut.addEventListener("click", async () => {
    await supabase.auth.signOut();
    location.hash = "#/entry";
    location.reload();
  });

  const myPin = document.getElementById("my-pin");
  if (myPin) myPin.addEventListener("click", async () => {
    const me = currentMember();
    if (!me) { alert("まず名前を選んでください"); return; }
    const v = prompt(me.pin_hash
      ? "新しいPIN（4桁）。外すときは空欄でOK"
      : "自分のPIN（4桁の数字）。名前の切り替えのときに聞きます");
    if (v === null) return;
    const trimmed = v.trim();
    if (trimmed && !/^\d{4}$/.test(trimmed)) { alert("4桁の数字で入れてください"); return; }
    await setMemberPin(me.id, trimmed ? await sha256Hex(trimmed) : null);
    renderSettings(container);
  });

  if (!admin) return;

  document.getElementById("add-task").addEventListener("click", async () => {
    if (!(await requireAdminPin("家事の追加"))) return;
    openTaskEditor(container, null);
  });
  container.querySelectorAll("[data-edit-task]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!(await requireAdminPin("家事の編集"))) return;
      openTaskEditor(container, state.allTasks.find((t) => t.id === btn.dataset.editTask));
    });
  });

  document.getElementById("add-member-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("add-member-name").value.trim();
    if (!name) return;
    if (!(await requireAdminPin("家族の追加"))) return;
    await addMember(name);
    renderSettings(container);
  });
  container.querySelectorAll("[data-rename]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const m = state.allMembers.find((x) => x.id === btn.dataset.rename);
      if (!(await requireAdminPin("家族の編集"))) return;
      const v = prompt("名前", m.name);
      if (v && v.trim() && v.trim() !== m.name) {
        await renameMember(m.id, v.trim());
        renderSettings(container);
      }
    });
  });
  container.querySelectorAll("[data-hide]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const m = state.allMembers.find((x) => x.id === btn.dataset.hide);
      if (!(await requireAdminPin("家族の編集"))) return;
      if (confirm(`${m.name}さんを表示しないようにしますか？（過去の記録と花は残ります）`)) {
        await hideMember(m.id);
        renderSettings(container);
      }
    });
  });

  document.getElementById("issue-invite").addEventListener("click", async () => {
    if (!(await requireAdminPin("招待の発行"))) return;
    const { data, error } = await supabase.rpc("create_invite", {
      p_household_id: state.household.id, p_valid_days: 7,
    });
    const out = document.getElementById("invite-out");
    out.hidden = false;
    out.textContent = error ? "発行できませんでした" : `招待コード: ${data}（7日間有効・1回だけ使えます）`;
  });
  container.querySelectorAll("[data-revoke]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!(await requireAdminPin("端末の失効"))) return;
      if (!confirm("この端末を使えなくしますか？")) return;
      const { error } = await supabase.rpc("revoke_access", {
        p_household_id: state.household.id, p_access_id: btn.dataset.revoke,
      });
      if (error) alert("失効できませんでした");
      else renderSettings(container);
    });
  });
  container.querySelectorAll("[data-role]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!(await requireAdminPin("管理者の変更"))) return;
      const { error } = await supabase.rpc("set_access_role", {
        p_household_id: state.household.id, p_access_id: btn.dataset.role, p_role: btn.dataset.to,
      });
      if (error) alert("変更できませんでした");
      else renderSettings(container);
    });
  });
}

/** 家事マスター編集シート */
function openTaskEditor(container, task) {
  const root = document.getElementById("sheet-root");
  const t = task || { name: "", category: "その他", place: "", tools: "", cycle_type: "record", cycle_value: "", slots: [], points: 10, steps: [] };
  root.innerHTML = `
    <div class="sheet-backdrop"><div class="sheet wide">
      <h3>${task ? "家事の編集" : "家事の追加"}</h3>
      <label class="field">名前 <input id="te-name" type="text" value="${esc(t.name)}"></label>
      <label class="field">カテゴリ
        <select id="te-category">${CATEGORIES.map((c) => `<option ${c === t.category ? "selected" : ""}>${c}</option>`).join("")}</select>
      </label>
      <label class="field">場所 <input id="te-place" type="text" value="${esc(t.place || "")}"></label>
      <label class="field">道具の場所 <input id="te-tools" type="text" value="${esc(t.tools || "")}"></label>
      <label class="field">周期
        <select id="te-cycle">${CYCLES.map(([v, l]) => `<option value="${v}" ${v === t.cycle_type ? "selected" : ""}>${l}</option>`).join("")}</select>
      </label>
      <label class="field">周期の値 <input id="te-cycle-value" type="text" value="${esc(t.cycle_value || "")}" placeholder="曜日・第n週・日数"></label>
      <label class="field">時間帯（カンマ区切り） <input id="te-slots" type="text" value="${esc((t.slots || []).join(","))}" placeholder="朝,昼,夜"></label>
      <label class="field">ポイント <input id="te-points" type="number" min="0" step="10" value="${t.points}"></label>
      <label class="field">手順（1行に1つ）
        <textarea id="te-steps" rows="4">${esc((t.steps || []).join("\n"))}</textarea>
      </label>
      <p class="note">ポイントを変えても、過去の精算は変わりません</p>
      <p class="error" id="te-error" hidden></p>
      <div class="sheet-actions">
        <button class="btn ghost" data-close type="button">やめる</button>
        ${task ? `<button class="btn danger-ghost" id="te-archive" type="button">表示しない</button>` : ""}
        <button class="btn primary" id="te-save" type="button">保存</button>
      </div>
    </div></div>`;
  const close = () => { root.innerHTML = ""; };
  root.querySelector(".sheet-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });
  root.querySelector("[data-close]").addEventListener("click", close);
  document.getElementById("te-save").addEventListener("click", async () => {
    const patch = {
      name: document.getElementById("te-name").value.trim(),
      category: document.getElementById("te-category").value,
      place: document.getElementById("te-place").value.trim(),
      tools: document.getElementById("te-tools").value.trim(),
      cycle_type: document.getElementById("te-cycle").value,
      cycle_value: document.getElementById("te-cycle-value").value.trim(),
      slots: document.getElementById("te-slots").value.split(",").map((s) => s.trim()).filter(Boolean),
      points: Number(document.getElementById("te-points").value) || 0,
      steps: document.getElementById("te-steps").value.split("\n").map((s) => s.trim()).filter(Boolean),
    };
    const err = document.getElementById("te-error");
    if (!patch.name) { err.hidden = false; err.textContent = "名前を入れてください"; return; }
    try {
      if (task) await saveTask(task.id, patch);
      else await addTask(patch);
      close();
      renderSettings(container);
    } catch (e) { err.hidden = false; err.textContent = "保存できませんでした"; }
  });
  const arch = document.getElementById("te-archive");
  if (arch) arch.addEventListener("click", async () => {
    if (confirm("この家事を表示しないようにしますか？（過去の記録は残ります）")) {
      await archiveTask(task.id);
      close();
      renderSettings(container);
    }
  });
}
