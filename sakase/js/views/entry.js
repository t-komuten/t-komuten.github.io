// 入場画面: 世帯に入る前。「はじめる」と「コードで入る」、管理者は Google ログイン。
// 世帯に入る前は家族の名前を出さない（デザイン案 §3）。
import { supabase } from "../supabase-client.js";
import { state, resolveHousehold } from "../state.js";

export function renderEntry(container) {
  container.innerHTML = `
    <main class="entry">
      <h1 class="entry-title">家事🌸咲かせ</h1>
      <p class="entry-sub">家族の花を育てましょう</p>

      <section class="entry-block">
        <h2>家族の端末から</h2>
        <p class="note">管理者から届いた招待コードを入れてください</p>
        <div class="code-row">
          <input id="invite-code" type="text" placeholder="招待コード" autocomplete="off"
                 autocapitalize="characters" maxlength="12">
          <button class="btn primary" id="join-btn" type="button">はじめる</button>
        </div>
        <p class="error" id="join-error" hidden></p>
      </section>

      <section class="entry-block">
        <h2>管理者はこちら</h2>
        <button class="btn ghost" id="google-btn" type="button">管理者はGoogleでログイン</button>
        <p class="error" id="google-error" hidden></p>
      </section>
    </main>`;

  document.getElementById("join-btn").addEventListener("click", async () => {
    const code = document.getElementById("invite-code").value.trim();
    const err = document.getElementById("join-error");
    err.hidden = true;
    if (!code) {
      err.hidden = false;
      err.textContent = "招待コードを入れてください";
      return;
    }
    try {
      const { error } = await supabase.rpc("redeem_invite", { p_code: code });
      if (error) throw error;
      const ok = await resolveHousehold();
      if (ok) location.hash = "#/name";
      else throw new Error("世帯が見つかりませんでした");
    } catch (e) {
      err.hidden = false;
      err.textContent = "コードがちがうか、期限が切れているようです。管理者に確認できます";
    }
  });

  document.getElementById("google-btn").addEventListener("click", async () => {
    const err = document.getElementById("google-error");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) {
      err.hidden = false;
      err.textContent = "ログイン画面を開けませんでした";
    }
  });
}

/** 世帯作成フォーム（Google ログイン済みで、まだ世帯が無い管理者向け） */
export function renderCreateHousehold(container) {
  container.innerHTML = `
    <main class="entry">
      <h1 class="entry-title">家事🌸咲かせ</h1>
      <p class="entry-sub">管理者として入りました。世帯を作りましょう</p>
      <section class="entry-block">
        <label class="field">世帯の名前
          <input id="hh-name" type="text" placeholder="例: 徳永家" maxlength="30">
        </label>
        <label class="field">家族の名前（1行に1人）
          <textarea id="hh-members" rows="4" placeholder="名前を1行に1人ずつ"></textarea>
        </label>
        <p class="error" id="create-error" hidden></p>
        <button class="btn primary wide" id="create-btn" type="button">世帯を作る</button>
        <p class="note">家事マスター25件と「よく買うもの」が入った状態で始まります。</p>
      </section>
    </main>`;

  document.getElementById("create-btn").addEventListener("click", async () => {
    const err = document.getElementById("create-error");
    const name = document.getElementById("hh-name").value.trim();
    const members = document.getElementById("hh-members").value
      .split("\n").map((s) => s.trim()).filter(Boolean);
    err.hidden = true;
    if (!name || members.length === 0) {
      err.hidden = false;
      err.textContent = "世帯の名前と、家族の名前を入れてください";
      return;
    }
    try {
      const { error } = await supabase.rpc("create_household", {
        p_name: name,
        p_member_names: members,
      });
      if (error) throw error;
      const ok = await resolveHousehold();
      if (ok) location.hash = "#/name";
      else throw new Error("世帯を作れませんでした");
    } catch (e) {
      err.hidden = false;
      err.textContent = "世帯を作れませんでした。もう一度試してください";
    }
  });
}
