// 花のドメインロジック（要件v2・デザイン案言葉版が正）
// - 花は家族合計ポイントで育つ。満開は 8,739pt（実測の正）
// - 7段階の刻み: 300 / 1,000 / 2,500 / 4,500 / 6,500 / 8,000 / 8,739pt
// - 満開後は 2つ目の花が育ち始める（剰余で段階を出し、満開した回数も数える）
// - 後退表現（しおれる・枯れる）は使わない
import { monthOf } from "./date-util.js";

export const BLOOM = 8739;

// 段階の定義: index 0 = たね（0pt）。threshold は「その姿が始まる」ポイント（今の花の中での値）
export const STAGES = [
  { key: "seed",     name: "たね",       threshold: 0 },
  { key: "sprout",   name: "めばえ",     threshold: 300 },
  { key: "futaba",   name: "ふたば",     threshold: 1000 },
  { key: "wakaba",   name: "わかば",     threshold: 2500 },
  { key: "tsubomi",  name: "つぼみ",     threshold: 4500 },
  { key: "ichirin",  name: "いちりん",   threshold: 6500 },
  { key: "sakisoro", name: "さきそろい", threshold: 8000 },
  { key: "mankai",   name: "まんかい",   threshold: 8739 },
];

// 段階が上がったときの一言（到達した姿だけを言う。数字は出さない）
export const STAGE_MESSAGES = {
  sprout: "めが出たよ",
  futaba: "ふたばになったよ",
  wakaba: "はっぱが増えてきたよ",
  tsubomi: "つぼみが見えてきたよ",
  ichirin: "一輪咲いたよ",
  sakisoro: "たくさん咲いてきたよ",
  mankai: "まんかい！今月の花が満開になったよ",
};

// 月の花（旧PWA版 FLOWERS の踏襲）と、つぼみ以降の作画に使う花の色
export const MONTH_FLOWERS = [
  { name: "椿",         petal: "#d6455a", center: "#f2c14e" },
  { name: "梅",         petal: "#e78aa5", center: "#f6d365" },
  { name: "桜",         petal: "#f3b8c6", center: "#e2708a" },
  { name: "チューリップ", petal: "#e4572e", center: "#f2c14e" },
  { name: "藤",         petal: "#9a7bc8", center: "#e8ddf5" },
  { name: "紫陽花",     petal: "#7d9fd1", center: "#dbe7f7" },
  { name: "ひまわり",   petal: "#f2b705", center: "#7a4a12" },
  { name: "朝顔",       petal: "#5b7fd4", center: "#f5f7ff" },
  { name: "コスモス",   petal: "#e58bb1", center: "#f2c14e" },
  { name: "金木犀",     petal: "#eda33c", center: "#c96a12" },
  { name: "菊",         petal: "#e9c33c", center: "#c9930a" },
  { name: "ポインセチア", petal: "#c92a32", center: "#f2c14e" },
];

// 2027-01-02: アイコン（ひまわり）に合わせて、花は通年ひまわりに固定する（がくの指示）。
// MONTH_FLOWERS の月替わりデータは将来戻せるよう残し、選択だけを固定する。
export function flowerOfMonth(ym) {
  return MONTH_FLOWERS[6]; // ひまわり
}

/**
 * 月の合計ポイントから花の状態を出す。
 * 返り値: { stageIndex, stage, blooms, inFlower（今の花の中のpt）, flowerNo }
 * 満開ちょうど（剰余0 かつ pt>0）は「満開の姿」のままにする。
 */
export function flowerState(monthPoints, full = BLOOM) {
  const p = Math.max(0, monthPoints | 0);
  const blooms = Math.floor(p / full);
  let inFlower = p % full;
  let flowerNo = blooms + 1;
  if (p > 0 && inFlower === 0) {
    inFlower = full; // 満開ちょうどは満開の姿
    flowerNo = blooms;
  }
  let stageIndex = 0;
  STAGES.forEach((s, i) => {
    const t = Math.round((s.threshold / BLOOM) * full);
    if (inFlower >= t) stageIndex = i;
  });
  return { stageIndex, stage: STAGES[stageIndex], blooms, inFlower, flowerNo, points: p };
}

/** 先月の花の結果文言（到達した段階だけで言う） */
export function prevFlowerText(prev) {
  if (!prev) return "";
  const st = flowerState(prev.points);
  if (st.blooms >= 1 || st.stage.key === "mankai") return "先月の花は満開でした";
  const names = {
    seed: "先月はたねを植えました",
    sprout: "先月は芽が出ました",
    futaba: "先月は双葉になりました",
    wakaba: "先月は葉が増えました",
    tsubomi: "先月はつぼみが見えました",
    ichirin: "先月は一輪咲きました",
    sakisoro: "先月はたくさん咲きました",
  };
  return names[st.stage.key] || "";
}

/**
 * 花の SVG（姿は段階で切り替える）。
 * 段階1〜4（たね〜わかば）は全月共通（土・芽・葉は緑の濃淡だけ）。
 * 段階5以降は月の花の色で描く。UI の色は緑の濃淡に統一し、鮮やかな色は花だけ。
 */
export function flowerSVG(stageKey, flower, size = 120) {
  const leaf = "#3e7d4e", leafDark = "#2c5c39", leafLight = "#7fae8b", soil = "#5d7a5f";
  const petal = flower?.petal || "#c92a32", center = flower?.center || "#f2c14e";
  const cx = 60;
  const ground = `<ellipse cx="${cx}" cy="106" rx="34" ry="6" fill="${soil}"/>`;
  const stem = (h) => `<path d="M${cx} 106 C ${cx - 3} ${106 - h * 0.5}, ${cx + 3} ${106 - h * 0.6}, ${cx} ${106 - h}" stroke="${leafDark}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  const leafPair = (y, r) => `
    <path d="M${cx} ${y} q ${-r} ${-r * 0.4} ${-r - 4} ${-r}" fill="${leaf}"/>
    <path d="M${cx} ${y} q ${r} ${-r * 0.4} ${r + 4} ${-r}" fill="${leafLight}"/>`;
  const bloom = (x, y, r) => `
    <g>
      ${[0, 72, 144, 216, 288].map((a) => {
        const rad = (a * Math.PI) / 180;
        const px = x + Math.cos(rad) * r * 0.62, py = y + Math.sin(rad) * r * 0.62;
        return `<ellipse cx="${px}" cy="${py}" rx="${r * 0.55}" ry="${r * 0.38}" fill="${petal}" transform="rotate(${a} ${px} ${py})"/>`;
      }).join("")}
      <circle cx="${x}" cy="${y}" r="${r * 0.34}" fill="${center}"/>
    </g>`;

  let body = "";
  switch (stageKey) {
    case "seed":
      body = `${ground}<ellipse cx="${cx}" cy="103" rx="5" ry="3.5" fill="${leafDark}"/>`;
      break;
    case "sprout":
      body = `${ground}${stem(16)}<path d="M${cx} 90 q -8 -8 -13 -7 q 6 8 13 7" fill="${leaf}"/><path d="M${cx} 90 q 8 -8 13 -7 q -6 8 -13 7" fill="${leafLight}"/>`;
      break;
    case "futaba":
      body = `${ground}${stem(26)}${leafPair(88, 10)}`;
      break;
    case "wakaba":
      body = `${ground}${stem(44)}${leafPair(96, 9)}${leafPair(76, 12)}`;
      break;
    case "tsubomi":
      body = `${ground}${stem(52)}${leafPair(96, 9)}${leafPair(80, 11)}
        <ellipse cx="${cx}" cy="48" rx="7" ry="10" fill="${petal}"/>
        <path d="M${cx} 58 q -6 -2 -7 -8 q 6 0 7 4 q 1 -4 7 -4 q -1 6 -7 8" fill="${leaf}"/>`;
      break;
    case "ichirin":
      body = `${ground}${stem(56)}${leafPair(96, 9)}${leafPair(82, 11)}${bloom(cx, 44, 15)}`;
      break;
    case "sakisoro":
      body = `${ground}${stem(56)}${leafPair(96, 9)}${leafPair(82, 11)}
        ${bloom(cx - 16, 58, 11)}${bloom(cx + 16, 58, 11)}${bloom(cx, 40, 15)}`;
      break;
    case "mankai":
      body = `${ground}${stem(58)}${leafPair(98, 9)}${leafPair(84, 11)}
        ${bloom(cx - 24, 66, 11)}${bloom(cx + 24, 66, 11)}${bloom(cx - 13, 48, 13)}
        ${bloom(cx + 13, 48, 13)}${bloom(cx, 30, 15)}`;
      break;
    default:
      body = ground;
  }
  return `<svg viewBox="0 0 120 116" width="${size}" height="${Math.round(size * 0.97)}" aria-hidden="true">${body}</svg>`;
}
