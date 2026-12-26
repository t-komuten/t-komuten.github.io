// 買い物タブ: 花は置かない。主役はリスト。
// トリップ中はリストだけを大きな行で見せる。買えなかったものは次回へ持ち越す。
import { state, currentMember } from "../state.js";
import {
  addShoppingItem, toggleShoppingItem, deleteShoppingItem,
  addFrequentItem, deleteFrequentItem, startTrip, cancelTrip, recordTask,
} from "../api.js";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function renderShopping(container) {
  const tripTask = state.tasks.find((t) => t.kind === "shopping");
  const items = state.shoppingItems;

  if (tripTask) {
    // ---- トリップ中 ----
    container.innerHTML = `
      <main class="shopping trip">
        <h2>買い物中</h2>
        <div class="trip-list">
          ${items.map((i) => `
            <label class="trip-row ${i.purchased ? "bought" : ""}">
              <input type="checkbox" data-toggle="${i.id}" ${i.purchased ? "checked" : ""}>
              <span>${esc(i.name)}</span>
              ${i.memo ? `<small>${esc(i.memo)}</small>` : ""}
            </label>`).join("") || `<p class="note">リストが空です</p>`}
        </div>
        <button class="btn primary wide" id="trip-finish" type="button">買い物を終わる</button>
        <button class="btn ghost wide" id="trip-cancel" type="button">やめる（残りは次回にまわします）</button>
      </main>`;
    container.querySelectorAll("[data-toggle]").forEach((cb) => {
      cb.addEventListener("change", async () => {
        const item = items.find((i) => i.id === cb.dataset.toggle);
        await toggleShoppingItem(item);
        renderShopping(container);
      });
    });
    document.getElementById("trip-finish").addEventListener("click", async () => {
      if (!currentMember()) {
        alert("まず名前を選んでください");
        location.hash = "#/name";
        return;
      }
      try {
        await recordTask(tripTask, "", "done"); // 300pt は終了した人の記録に。内部で買えた品を消し込み、残りは持ち越し
        container.innerHTML = `
          <main class="shopping">
            <p class="trip-done">買えたものを記録しました。残りは次回にまわします</p>
            <button class="btn primary wide" id="back-list" type="button">リストへもどる</button>
          </main>`;
        document.getElementById("back-list").addEventListener("click", () => renderShopping(container));
      } catch (e) { alert(e.message || "記録できませんでした"); }
    });
    document.getElementById("trip-cancel").addEventListener("click", async () => {
      await cancelTrip();
      renderShopping(container);
    });
    return;
  }

  // ---- 通常のリスト ----
  container.innerHTML = `
    <main class="shopping">
      <h2>買い物リスト</h2>
      <form id="add-form" class="add-row">
        <input id="add-name" type="text" placeholder="買うもの" autocomplete="off">
        <button class="btn primary" type="submit">追加</button>
      </form>
      <div class="shop-list">
        ${items.map((i) => `
          <div class="shop-row">
            <label class="shop-check">
              <input type="checkbox" data-toggle="${i.id}" ${i.purchased ? "checked" : ""}>
              <span class="${i.purchased ? "bought" : ""}">${esc(i.name)}</span>
              ${i.memo ? `<small>${esc(i.memo)}</small>` : ""}
            </label>
            <button class="btn mini ghost" data-del="${i.id}" type="button">消す</button>
          </div>`).join("") || `<p class="note">リストは空です</p>`}
      </div>

      <section class="frequent">
        <h3>よく買うもの</h3>
        <div class="chips">
          ${state.frequentItems.map((f) => `
            <span class="chip">
              <button type="button" data-freq="${f.id}">${esc(f.name)}</button>
              <button type="button" class="chip-x" data-freq-del="${f.id}" aria-label="消す">×</button>
            </span>`).join("")}
        </div>
        <form id="freq-form" class="add-row small">
          <input id="freq-name" type="text" placeholder="よく買うものを登録" autocomplete="off">
          <button class="btn" type="submit">登録</button>
        </form>
      </section>

      <button class="btn primary wide" id="trip-start" type="button" ${items.length ? "" : "disabled"}>買い物をはじめる</button>

      ${state.trips.length ? `
      <section class="trip-history">
        <h3>買い物の記録</h3>
        ${state.trips.map((t) => `
          <div class="trip-row-hist">
            <span>${esc(t.trip_date.slice(5).replace("-", "/"))}</span>
            <span>${esc((t.items || []).join("、"))}</span>
            <span>${t.member_name_snapshot ? esc(t.member_name_snapshot) : ""}</span>
          </div>`).join("")}
      </section>` : ""}
    </main>`;

  document.getElementById("add-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("add-name").value.trim();
    if (!name) return;
    await addShoppingItem(name);
    renderShopping(container);
  });
  container.querySelectorAll("[data-toggle]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      await toggleShoppingItem(items.find((i) => i.id === cb.dataset.toggle));
      renderShopping(container);
    });
  });
  container.querySelectorAll("[data-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteShoppingItem(items.find((i) => i.id === btn.dataset.del));
      renderShopping(container);
    });
  });
  container.querySelectorAll("[data-freq]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const f = state.frequentItems.find((x) => x.id === btn.dataset.freq);
      await addShoppingItem(f.name, f.memo || "");
      renderShopping(container);
    });
  });
  container.querySelectorAll("[data-freq-del]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteFrequentItem(state.frequentItems.find((x) => x.id === btn.dataset.freqDel));
      renderShopping(container);
    });
  });
  document.getElementById("freq-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("freq-name").value.trim();
    if (!name) return;
    await addFrequentItem(name);
    renderShopping(container);
  });
  document.getElementById("trip-start").addEventListener("click", async () => {
    await startTrip();
    renderShopping(container);
  });
}
