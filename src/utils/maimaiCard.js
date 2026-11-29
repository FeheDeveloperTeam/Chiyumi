// 마이마이 DX 레이팅 대상곡(B50) 카드 이미지 — /전적검색 → 아케이드 게임 → 마이마이 DX.
// maishift 개발자 약관 8.1(자켓 이미지는 주소 그대로만 쓰고 복제해 게시하지 않음) 때문에 자켓·아이콘 같은 게임 이미지는
// 그리지 않고, 난이도 색·랭크·FC/AP 배지로만 꾸민다. 아래에 maishift 출처와 비공식 표시를 넣는다(약관 9).
// 글꼴: 한국어·영문은 IBM Plex Sans KR, 곡 제목의 일본어(가나·한자)는 Noto Sans JP(OFL)로 대체 표시한다.
const path = require("path");
const { createCanvas, GlobalFonts } = require("@napi-rs/canvas");
const { boldBase64, regularBase64 } = require("../assets/fontData");

GlobalFonts.register(Buffer.from(boldBase64, "base64"), "Plex Bold");
GlobalFonts.register(Buffer.from(regularBase64, "base64"), "Plex Regular");
GlobalFonts.registerFromPath(path.join(__dirname, "../../assets/fonts/NotoSansJP-Bold.otf"), "Noto JP Bold");
GlobalFonts.registerFromPath(path.join(__dirname, "../../assets/fonts/NotoSansJP-Regular.otf"), "Noto JP Regular");

const BOLD = (px) => `${px}px 'Plex Bold', 'Noto JP Bold'`;
const REG = (px) => `${px}px 'Plex Regular', 'Noto JP Regular'`;

const W = 1200;
const PAD = 32;
const COLS = 5;
const GAP = 12;
const CELL_W = Math.floor((W - PAD * 2 - GAP * (COLS - 1)) / COLS);
const CELL_H = 126;
const HEADER_H = 178;
const SECTION_H = 46;

const BG = "#14161f";
const PANEL = "#1d2130";
const TEXT = "#f2f3f7";
const MUTED = "#9aa0b4";

// 난이도 색(게임과 비슷한 색)
const DIFF_COLOR = { BASIC: "#45c124", ADVANCED: "#f5b50a", EXPERT: "#ff5a66", MASTER: "#a05cdf", RE_MASTER: "#d8b8ff" };
// DX 레이팅 색 구간
const RATING_TIERS = [
  [15000, "rainbow"], [14500, "#bfe6ff"], [14000, "#f5c542"], [13000, "#c9d0da"], [12000, "#c8875a"],
  [10000, "#a45bff"], [7000, "#ff5a5a"], [4000, "#f2c94c"], [2000, "#3cc06a"], [1000, "#3a8fff"], [0, "#e9ecf2"],
];
const TITLE_TIER = { NORMAL: "#8b92a6", BRONZE: "#c8875a", SILVER: "#c9d0da", GOLD: "#f5c542", RAINBOW: "rainbow" };
const COMBO_COLOR = { "AP+": "#ffb300", AP: "#ffb300", "FC+": "#3ccf6e", FC: "#3ccf6e" };
const SYNC_COLOR = { "FDX+": "#3ab8ff", FDX: "#3ab8ff", "FS+": "#7ad0ff", FS: "#7ad0ff", SYNC: "#6b7389" };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function rainbow(ctx, x, y, w) {
  const g = ctx.createLinearGradient(x, y, x + w, y);
  ["#ff6b6b", "#ffb36b", "#ffe66b", "#7dffa1", "#6bd5ff", "#a78bff"].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
  return g;
}

const paint = (ctx, color, x, y, w) => (color === "rainbow" ? rainbow(ctx, x, y, w) : color);

// 칸 너비를 넘으면 …으로 자른다
function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

function badge(ctx, text, x, y, color, { font = BOLD(12), fg = "#111" } = {}) {
  ctx.font = font;
  const w = ctx.measureText(text).width + 12;
  roundRect(ctx, x, y, w, 19, 9);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 6, y + 10);
  ctx.textBaseline = "alphabetic";
  return w;
}

function drawCell(ctx, e, x, y) {
  const color = DIFF_COLOR[e.diffKey] ?? "#888";
  roundRect(ctx, x, y, CELL_W, CELL_H, 12);
  ctx.fillStyle = PANEL;
  ctx.fill();
  // 왼쪽 난이도 띠
  ctx.save();
  roundRect(ctx, x, y, CELL_W, CELL_H, 12);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 6, CELL_H);
  const g = ctx.createLinearGradient(x, y, x + CELL_W, y);
  g.addColorStop(0, `${color}33`);
  g.addColorStop(1, `${color}00`);
  ctx.fillStyle = g;
  ctx.fillRect(x + 6, y, CELL_W - 6, CELL_H);
  ctx.restore();

  const left = x + 16;
  // 순위 · 레이트
  ctx.font = BOLD(13);
  ctx.fillStyle = MUTED;
  ctx.fillText(`#${e.rank}`, left, y + 22);
  ctx.font = BOLD(22);
  ctx.fillStyle = TEXT;
  ctx.textAlign = "right";
  ctx.fillText(String(e.rating), x + CELL_W - 12, y + 26);
  ctx.textAlign = "left";

  // 곡명
  ctx.font = BOLD(15);
  ctx.fillStyle = TEXT;
  ctx.fillText(fitText(ctx, e.title, CELL_W - 30), left, y + 47);

  // 난이도 · 상수
  ctx.font = BOLD(12);
  ctx.fillStyle = color;
  const diffText = `${e.diff} ${e.constant != null ? e.constant.toFixed(1) : e.level}${e.estimated ? "?" : ""}`;
  ctx.fillText(diffText, left, y + 66);

  // 달성률 · 랭크
  ctx.font = BOLD(17);
  ctx.fillStyle = TEXT;
  const ach = `${e.achievement.toFixed(4)}%`;
  ctx.fillText(ach, left, y + 89);
  const achW = ctx.measureText(ach).width;
  ctx.font = BOLD(13);
  ctx.fillStyle = e.grade.startsWith("SSS") ? "#ffd86b" : e.grade.startsWith("SS") ? "#f5c542" : e.grade.startsWith("S") ? "#e8d27a" : MUTED;
  ctx.fillText(e.grade, left + achW + 6, y + 89);

  // FC/AP · 싱크 배지 (달성률 아래 줄)
  let bx = left;
  const by = y + CELL_H - 28;
  if (e.combo) bx += badge(ctx, e.combo, bx, by, COMBO_COLOR[e.combo] ?? "#888") + 6;
  if (e.sync) badge(ctx, e.sync, bx, by, SYNC_COLOR[e.sync] ?? "#888", { fg: e.sync === "SYNC" ? TEXT : "#0b1a2a" });
}

function drawSection(ctx, title, sum, entries, y) {
  ctx.font = BOLD(20);
  ctx.fillStyle = TEXT;
  ctx.fillText(title, PAD, y + 28);
  const tw = ctx.measureText(title).width;
  ctx.font = REG(15);
  ctx.fillStyle = MUTED;
  ctx.fillText(`레이트 합 ${sum.toLocaleString("ko-KR")}`, PAD + tw + 12, y + 28);
  y += SECTION_H;
  entries.forEach((e, i) => {
    drawCell(ctx, e, PAD + (i % COLS) * (CELL_W + GAP), y + Math.floor(i / COLS) * (CELL_H + GAP));
  });
  return y + Math.ceil(entries.length / COLS) * (CELL_H + GAP);
}

const DAN = {
  NONE: "",
  ...Object.fromEntries(["初", "二", "三", "四", "五", "六", "七", "八", "九", "十"].flatMap((n, i) => [[`DAN_${i + 1}`, `${n}段`], [`SHIN_DAN_${i + 1}`, `真${n}段`]])),
  SHIN_KAIDEN: "真皆伝",
  URA_KAIDEN: "裏皆伝",
};

// profile: maishift /profiles 응답의 profile, entries: maimaiStats.toEntries 결과
function renderB50({ profile, handle, entries, updatedText }) {
  const fresh = entries.filter((e) => e.frame === "new");
  const old = entries.filter((e) => e.frame === "old");
  const rows = Math.ceil(fresh.length / COLS) + Math.ceil(old.length / COLS);
  const H = HEADER_H + SECTION_H * 2 + rows * (CELL_H + GAP) + 24 + 44;

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // ---- 머리
  const head = ctx.createLinearGradient(0, 0, W, HEADER_H);
  head.addColorStop(0, "#202a44");
  head.addColorStop(1, "#2a1f3d");
  roundRect(ctx, PAD, 22, W - PAD * 2, HEADER_H - 34, 18);
  ctx.fillStyle = head;
  ctx.fill();

  const p = profile || {};
  ctx.font = BOLD(15);
  ctx.fillStyle = "#3cc8e6";
  ctx.fillText("maimai DX · 레이팅 대상곡", PAD + 24, 56);
  ctx.font = BOLD(38);
  ctx.fillStyle = TEXT;
  // 게임 닉네임은 전각 문자(ｍａｉ…)라 글자 사이가 벌어져 보여서 보통 너비로 바꿔 그린다.
  ctx.fillText(fitText(ctx, String(p.name || handle).normalize("NFKC"), 560), PAD + 24, 102);

  // 칭호
  if (p.title?.text) {
    ctx.font = BOLD(13);
    const t = fitText(ctx, p.title.text, 520);
    const tw = ctx.measureText(t).width + 20;
    roundRect(ctx, PAD + 24, 114, tw, 24, 12);
    ctx.fillStyle = paint(ctx, TITLE_TIER[p.title.tier] ?? TITLE_TIER.NORMAL, PAD + 24, 114, tw);
    ctx.fill();
    ctx.fillStyle = "#151515";
    ctx.textBaseline = "middle";
    ctx.fillText(t, PAD + 34, 126.5);
    ctx.textBaseline = "alphabetic";
  }

  // 단 · 클래스 · 플레이 · 갱신
  const meta = [DAN[p.courseRank] || "", p.classRank || "", p.playCount?.total != null ? `플레이 ${p.playCount.total.toLocaleString("ko-KR")}회` : "", updatedText ? `${updatedText} 갱신` : ""]
    .filter(Boolean)
    .join("  ·  ");
  ctx.font = REG(14);
  ctx.fillStyle = "#c3c8d8";
  ctx.fillText(meta, PAD + 24, 160);

  // 레이팅 상자
  const rating = p.rating ?? 0;
  const tier = RATING_TIERS.find(([min]) => rating >= min)?.[1] ?? "#e9ecf2";
  const bw = 300;
  const bx = W - PAD - 24 - bw;
  roundRect(ctx, bx, 48, bw, 96, 16);
  ctx.fillStyle = "#11141d";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = paint(ctx, tier, bx, 48, bw);
  ctx.stroke();
  ctx.font = BOLD(14);
  ctx.fillStyle = MUTED;
  ctx.fillText("RATING", bx + 20, 76);
  ctx.font = BOLD(50);
  ctx.fillStyle = paint(ctx, tier, bx, 48, bw);
  ctx.textAlign = "right";
  ctx.fillText(rating.toLocaleString("ko-KR"), bx + bw - 20, 128);
  ctx.textAlign = "left";

  // ---- 신곡 15 · 구곡 35
  const sum = (list) => list.reduce((a, e) => a + (e.rating || 0), 0);
  let y = HEADER_H;
  y = drawSection(ctx, `신곡 ${fresh.length}`, sum(fresh), fresh, y);
  y = drawSection(ctx, `구곡 ${old.length}`, sum(old), old, y + 4);

  // ---- 바닥글(약관 9: 출처·비공식 표시)
  ctx.font = REG(13);
  ctx.fillStyle = MUTED;
  ctx.fillText("maishift(maimai.shiftpsh.com) 제공 · SEGA와 무관한 비공식 기능 · ? = 상수 추정", PAD, H - 22);
  ctx.textAlign = "right";
  ctx.font = BOLD(13);
  ctx.fillText(`Chiyumi · maishift @${handle}`, W - PAD, H - 22);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

module.exports = { renderB50 };
