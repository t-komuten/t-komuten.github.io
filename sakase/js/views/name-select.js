// 名前を選ぶ: 大きな名前カードだけ（しるし・色分けはしない＝凍結デザイン）。
// 初回は選択の直後にホーム画面追加の案内へ進む。
import { state, setCurrentMember, addHomeDone } from "../state.js";
import { verifyMemberPin } from "../components/pin-sheet.js";

export function renderNameSelect(container) {
  container.innerHTML = `
    <main class="name-select">
      <h1>あなたは誰？</h1>
      <p class="note">${state.household?.name ?? ""}の家事🌸咲かせ</p>
      <div class="name-cards">
        ${state.members.map((m) => `
          <button class="name-card" type="button" data-member="${m.id}">${m.name}</button>
        `).join("")}
      </div>
    </main>`;

  container.querySelectorAll("[data-member]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const member = state.members.find((m) => m.id === btn.dataset.member);
      if (!member) return;
      if (member.pin_hash) {
        const ok = await verifyMemberPin(member);
        if (!ok) return;
      }
      setCurrentMember(member.id);
      // 初回だけ、名前選択の直後にホーム画面追加の案内を出す（凍結デザイン）
      location.hash = addHomeDone() ? "#/chores" : "#/add-home";
    });
  });
}
