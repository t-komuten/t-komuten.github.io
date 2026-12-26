// 管理者PINシート（管理操作のときだけ、その場で出す。独立画面には遷移しない）
// PIN は誤タップ防止であり、権限の根拠は household_access.role（DB側）。
import { sha256Hex } from "../supabase-client.js";
import { state } from "../state.js";
import { setAdminPinHash } from "../api.js";

let failures = 0;

function sheet(html) {
  return new Promise((resolve) => {
    const root = document.getElementById("sheet-root");
    root.innerHTML = `<div class="sheet-backdrop"><div class="sheet">${html}</div></div>`;
    const close = (v) => { root.innerHTML = ""; resolve(v); };
    root.querySelector(".sheet-backdrop")
      .addEventListener("click", (e) => { if (e.target === e.currentTarget) close(false); });
    root.querySelectorAll("[data-close]").forEach((b) =>
      b.addEventListener("click", () => close(false)));
    root._resolve = close;
  });
}

/**
 * 管理操作の前に PIN を確認する。
 * - PIN 未設定なら、管理者にその場で設定してもらう（初回のみ）
 * - 間違えたら「PINがちがうようです」。急かす表現は使わない
 */
export async function requireAdminPin(actionLabel = "管理操作") {
  const saved = state.settings?.admin_pin_hash;
  if (!saved) {
    const ok = await sheet(`
      <h3>管理者の確認</h3>
      <p class="sheet-note">${actionLabel}には管理者PINを使います。まず4桁のPINを決めてください。</p>
      <input id="pin-new" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4"
             class="pin-input" placeholder="4桁の数字" autocomplete="new-password">
      <p class="sheet-error" hidden></p>
      <div class="sheet-actions">
        <button class="btn ghost" data-close>やめる</button>
        <button class="btn primary" id="pin-set">決める</button>
      </div>`);
    if (!ok) return false;
    return true; // 設定フローの中で検証済み
  }

  const root = document.getElementById("sheet-root");
  const result = await sheet(`
    <h3>管理者の確認</h3>
    <p class="sheet-note">管理者のPINを入れてください</p>
    <input id="pin-in" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4"
           class="pin-input" autocomplete="off">
    <p class="sheet-error" hidden></p>
    <div class="sheet-actions">
      <button class="btn ghost" data-close>やめる</button>
      <button class="btn primary" id="pin-ok">確認する</button>
    </div>`);
  return result === true;
}

// シート内のボタン配線（sheet() の Promise と連動）
document.addEventListener("click", async (e) => {
  const root = document.getElementById("sheet-root");
  if (!root || !root._resolve) return;

  if (e.target.id === "pin-set") {
    const v = document.getElementById("pin-new").value.trim();
    const err = root.querySelector(".sheet-error");
    if (!/^\d{4}$/.test(v)) {
      err.hidden = false;
      err.textContent = "4桁の数字で入れてください";
      return;
    }
    await setAdminPinHash(await sha256Hex(v));
    root._resolve(true);
  }

  if (e.target.id === "pin-ok") {
    const v = document.getElementById("pin-in").value.trim();
    const err = root.querySelector(".sheet-error");
    const hash = await sha256Hex(v);
    if (hash === state.settings?.admin_pin_hash) {
      failures = 0;
      root._resolve(true);
    } else {
      failures++;
      err.hidden = false;
      err.textContent = failures >= 3
        ? "PINがちがうようです。ゆっくりで大丈夫です。管理者に確認できます"
        : "PINがちがうようです";
    }
  }
});

/** 個人PIN（任意）の確認。設定した人だけ、名前切替時に聞く */
export async function verifyMemberPin(member) {
  if (!member.pin_hash) return true;
  const promise = sheet(`
    <h3>${member.name}さんのPIN</h3>
    <p class="sheet-note">PINを入れてください。忘れたら管理者に頼めます</p>
    <input id="pin-member" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4"
           class="pin-input" autocomplete="off">
    <p class="sheet-error" hidden></p>
    <div class="sheet-actions">
      <button class="btn ghost" data-close>やめる</button>
      <button class="btn primary" id="pin-member-ok">確認する</button>
    </div>`);
  // 照合先のハッシュをシート側に保持（pin-member-ok のハンドラが参照する）
  const sheetEl = document.querySelector("#sheet-root .sheet");
  if (sheetEl) sheetEl.dataset.expected = member.pin_hash;
  const result = await promise;
  return result === true;
}

document.addEventListener("click", async (e) => {
  if (e.target.id !== "pin-member-ok") return;
  const root = document.getElementById("sheet-root");
  if (!root || !root._resolve) return;
  const v = document.getElementById("pin-member").value.trim();
  // 対象メンバーはシートを開いた側が data 属性ではなく直前の選択で保持する簡易方式を避け、
  // 入力値のハッシュを呼び出し側で照合できるよう、ここではシートに埋めた期待値と比較する
  const expected = root.querySelector(".sheet")?.dataset.expected;
  const err = root.querySelector(".sheet-error");
  if ((await sha256Hex(v)) === expected) root._resolve(true);
  else { err.hidden = false; err.textContent = "PINがちがうようです"; }
});
