// ホーム画面追加の案内（初回フロー: 名前を選んだ直後。設定からも開ける）
import { markAddHomeDone } from "../state.js";

export function renderAddHome(container, { fromSettings = false } = {}) {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  container.innerHTML = `
    <main class="add-home">
      <h1>ホーム画面に追加すると、次からすぐ開けます</h1>
      ${isIOS ? `
        <ol class="steps">
          <li>画面の下（または上）にある共有メニューを開く</li>
          <li>「ホーム画面に追加」を選ぶ</li>
          <li>「追加」を押す</li>
        </ol>` : `
        <ol class="steps">
          <li>ブラウザのメニュー（︙）を開く</li>
          <li>「ホーム画面に追加」または「アプリをインストール」を選ぶ</li>
          <li>「追加」を押す</li>
        </ol>`}
      <p class="note">あとからでも、設定の「この端末」から追加できます</p>
      <button class="btn primary wide" id="addhome-done" type="button">
        ${fromSettings ? "もどる" : "わかった"}
      </button>
    </main>`;
  document.getElementById("addhome-done").addEventListener("click", () => {
    if (!fromSettings) markAddHomeDone();
    location.hash = fromSettings ? "#/settings" : "#/chores";
  });
}
