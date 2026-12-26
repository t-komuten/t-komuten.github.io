// 花の帯（家事タブ最上部）: 今の花の小さな姿と段階の一言だけを出す。
// 記録した瞬間に小さく反応する（はじけるアニメーション）。
import { flowerState, flowerSVG, flowerOfMonth, STAGE_MESSAGES } from "../domain/flower.js";
import { monthOf, todayStr } from "../domain/date-util.js";
import { state, monthPoints } from "../state.js";

export function renderFlowerBand(container, { justRecorded = false, prevStageKey = null } = {}) {
  const ym = monthOf(todayStr());
  const pts = monthPoints(ym);
  const fs = flowerState(pts, state.settings?.flower_full_points || 8739);
  const flower = flowerOfMonth(ym);
  const stageChanged = prevStageKey && prevStageKey !== fs.stage.key;
  const message = stageChanged
    ? STAGE_MESSAGES[fs.stage.key] || ""
    : `${flower.name}の花`;
  container.innerHTML = `
    <button class="flower-band ${justRecorded ? "react" : ""}" id="flower-band-btn" type="button">
      <span class="flower-band-art">${flowerSVG(fs.stage.key, flower, 44)}</span>
      <span class="flower-band-text">
        <span class="flower-band-stage">${fs.stage.name}</span>
        <span class="flower-band-msg">${message}</span>
      </span>
      ${fs.flowerNo > 1 ? `<span class="flower-band-no">${fs.flowerNo}つ目の花</span>` : ""}
    </button>`;
  document.getElementById("flower-band-btn")
    .addEventListener("click", () => { location.hash = "#/chores/flower"; });
}

/** 花パネル（帯タップで開く）: 今の花を大きく。数字はタップしたときだけ */
export function renderFlowerPanel(container) {
  const ym = monthOf(todayStr());
  const pts = monthPoints(ym);
  const full = state.settings?.flower_full_points || 8739;
  const fs = flowerState(pts, full);
  const flower = flowerOfMonth(ym);
  container.innerHTML = `
    <section class="panel flower-panel">
      <h2>${flower.name}の花</h2>
      <div class="flower-big">${flowerSVG(fs.stage.key, flower, 200)}</div>
      <p class="flower-stage-name">${fs.stage.name}</p>
      <p class="flower-points" hidden>${pts} pt</p>
      <p class="flower-hint">タップすると今月の合計が見えます</p>
      <button class="btn ghost" id="flower-back" type="button">もどる</button>
    </section>`;
  container.querySelector(".flower-big").addEventListener("click", () => {
    const el = container.querySelector(".flower-points");
    el.hidden = !el.hidden;
  });
  document.getElementById("flower-back")
    .addEventListener("click", () => { location.hash = "#/chores"; });
}
