// 家事🌸咲かせ — エントリポイントとルーティング
// 画面: 入場 / 世帯作成 / 名前を選ぶ / ホーム画面追加の案内 / 家事 / 記録 / 買い物 / 設定
import { supabase, configMissing } from "./supabase-client.js";
import {
  state, ensureSession, resolveHousehold, loadHouseholdData, currentMember,
} from "./state.js";
import { renderEntry, renderCreateHousehold } from "./views/entry.js";
import { renderNameSelect } from "./views/name-select.js";
import { renderAddHome } from "./views/add-home.js";
import { renderChores } from "./views/chores.js";
import { renderRecords } from "./views/records.js";
import { renderShopping } from "./views/shopping.js";
import { renderSettings } from "./views/settings.js";

const view = document.getElementById("view");
const tabbar = document.getElementById("tabbar");
const header = document.getElementById("app-header");

const MAIN_ROUTES = ["chores", "records", "shopping", "settings"];

function route() {
  const hash = location.hash.replace(/^#\//, "") || "chores";
  const [page, sub] = hash.split("/");
  return { page, sub };
}

function renderHeader() {
  const me = currentMember();
  header.innerHTML = state.household ? `
    <span class="hh-name">${state.household.name}の家事🌻咲かせ</span>
    <button class="me-btn" id="me-btn" type="button">${me ? me.name : "名前を選ぶ"}</button>` : "";
  const btn = document.getElementById("me-btn");
  if (btn) btn.addEventListener("click", () => { location.hash = "#/name"; });
}

function renderTabbar(page) {
  const show = MAIN_ROUTES.includes(page);
  tabbar.hidden = !show;
  if (!show) return;
  tabbar.innerHTML = [
    ["chores", "家事"],
    ["shopping", "買い物"],
    ["settings", "設定"],
  ].map(([key, label]) => `
    <button class="tab ${page === key || (key === "chores" && page === "records") ? "active" : ""}"
            data-tab="${key}" type="button">${label}</button>`).join("");
  tabbar.querySelectorAll("[data-tab]").forEach((b) => {
    b.addEventListener("click", () => { location.hash = `#/${b.dataset.tab}`; });
  });
}

async function render() {
  const { page, sub } = route();

  if (configMissing) {
    view.innerHTML = `<main class="entry"><h1>家事🌻咲かせ</h1>
      <p class="note">接続設定（config.js）がまだ入っていません。Supabase の URL と anon キーを設定してください。</p></main>`;
    tabbar.hidden = true;
    header.innerHTML = "";
    return;
  }

  try {
    await ensureSession();
  } catch (e) {
    view.innerHTML = `<main class="entry"><h1>家事🌻咲かせ</h1>
      <p class="note">もう一度つなぎます。記録は残っています</p>
      <button class="btn primary" onclick="location.reload()">開き直す</button></main>`;
    return;
  }

  const hasHousehold = await resolveHousehold();

  if (!hasHousehold) {
    header.innerHTML = "";
    tabbar.hidden = true;
    // Google ログイン済み（匿名でない）のに世帯が無い = 管理者の初回 → 世帯作成
    if (state.user && !state.user.is_anonymous) renderCreateHousehold(view);
    else renderEntry(view);
    return;
  }

  await loadHouseholdData();
  renderHeader();

  if (page === "name") { tabbar.hidden = true; renderNameSelect(view); return; }
  if (page === "add-home") { tabbar.hidden = true; renderAddHome(view); return; }
  if (!currentMember() && page !== "settings") {
    tabbar.hidden = true;
    renderNameSelect(view);
    return;
  }

  renderTabbar(page);
  if (page === "shopping") renderShopping(view);
  else if (page === "settings") await renderSettings(view);
  else if (page === "records") await renderRecords(view);
  else renderChores(view, sub);
}

window.addEventListener("hashchange", render);
window.addEventListener("kaji:rerender", render);
supabase.auth.onAuthStateChange(() => { render(); });
render();
