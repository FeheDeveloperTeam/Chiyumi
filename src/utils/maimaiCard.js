// 마이마이 DX 카드 이미지: 요약 카드(renderSummary)와 신곡 15·구곡 35 목록 카드(renderFrame), 레이팅 구간마다 다른 자체 디자인 틀(drawRatingPlate) — /전적검색 → 아케이드 게임 → 마이마이 DX.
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

const BG = "#14161f";
const PANEL = "#1d2130";
const TEXT = "#f2f3f7";
const MUTED = "#9aa0b4";

// 난이도 색(게임과 비슷한 색)
const DIFF_COLOR = { BASIC: "#45c124", ADVANCED: "#f5b50a", EXPERT: "#ff5a66", MASTER: "#a05cdf", RE_MASTER: "#d8b8ff" };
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


const DAN = {
  NONE: "",
  ...Object.fromEntries(["初", "二", "三", "四", "五", "六", "七", "八", "九", "十"].flatMap((n, i) => [[`DAN_${i + 1}`, `${n}段`], [`SHIN_DAN_${i + 1}`, `真${n}段`]])),
  SHIN_KAIDEN: "真皆伝",
  URA_KAIDEN: "裏皆伝",
};

// ---- 레이팅 틀: 구간마다 다른 치유미 자체 디자인(게임 그림은 쓰지 않는다)
//   흰~보라: 색 그라데이션 + 사선 줄무늬·물방울 / 동~백금: 금속 광택 + 반사광 + 입체 테두리 / 무지개: 무지개 + 반짝이 별
const PLATES = [
  { min: 15000, name: "무지개", kind: "rainbow" },
  { min: 14500, name: "백금", kind: "metal", colors: ["#f4fbff", "#b9dcf2", "#eef8ff", "#8fb8d6"], edge: "#e6f6ff", text: "#123047" },
  { min: 14000, name: "금", kind: "metal", colors: ["#fff3b0", "#e6b422", "#fff0a0", "#b8860b"], edge: "#fff6c8", text: "#3d2a00" },
  { min: 13000, name: "은", kind: "metal", colors: ["#f7f9fc", "#b8c0cc", "#eef1f6", "#8e97a6"], edge: "#ffffff", text: "#1f2733" },
  { min: 12000, name: "동", kind: "metal", colors: ["#f3c49a", "#b46a3c", "#e8b183", "#7d4320"], edge: "#ffd8b5", text: "#2e1406" },
  { min: 10000, name: "보라", kind: "flat", colors: ["#c48bff", "#7b3fe0"], text: "#ffffff" },
  { min: 7000, name: "빨강", kind: "flat", colors: ["#ff8a8a", "#e0303f"], text: "#ffffff" },
  { min: 4000, name: "노랑", kind: "flat", colors: ["#ffe680", "#f0b400"], text: "#3a2a00" },
  { min: 2000, name: "초록", kind: "flat", colors: ["#8cf0a8", "#22a64a"], text: "#ffffff" },
  { min: 1000, name: "파랑", kind: "flat", colors: ["#8cc6ff", "#2f7be8"], text: "#ffffff" },
  { min: 0, name: "흰색", kind: "flat", colors: ["#ffffff", "#d6dbe6"], text: "#2a2f3c" },
];
const plateOf = (rating) => PLATES.find((p) => rating >= p.min) ?? PLATES[PLATES.length - 1];

function star(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 === 0 ? r : r * 0.35;
    const a = (Math.PI / 4) * i - Math.PI / 2;
    ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

// x,y,w,h 안에 틀을 그리고 레이팅 숫자·구간 이름·다음 단계 문구를 얹는다.
function drawRatingPlate(ctx, x, y, w, h, rating, { label = true, sub = null, numberSize = 80 } = {}) {
  const plate = plateOf(rating);
  const r = Math.min(22, h / 4);
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();

  // 바탕
  if (plate.kind === "rainbow") {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    ["#ff7a8a", "#ffb36b", "#ffe66b", "#7dffa1", "#6bd5ff", "#a78bff", "#ff8bd8"].forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
    ctx.fillStyle = g;
  } else if (plate.kind === "metal") {
    const g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    plate.colors.forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, plate.colors[0]);
    g.addColorStop(1, plate.colors[1]);
    ctx.fillStyle = g;
  }
  ctx.fillRect(x, y, w, h);

  // 무늬
  if (plate.kind === "flat") {
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 10;
    for (let i = -h; i < w + h; i += 34) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + h, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(x + w - 30 - (i % 3) * 22, y + 24 + Math.floor(i / 3) * 22, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (plate.kind === "metal") {
    // 반사광 줄기 두 개
    for (const [off, width, alpha] of [[0.22, 46, 0.55], [0.42, 18, 0.4]]) {
      const sx = x + w * off;
      const g = ctx.createLinearGradient(sx, y, sx + width, y);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(sx, y + h);
      ctx.lineTo(sx + width, y + h);
      ctx.lineTo(sx + width + h * 0.6, y);
      ctx.lineTo(sx + h * 0.6, y);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // 무지개: 반짝이 별
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    [[0.05, 0.82, 8], [0.2, 0.7, 5], [0.9, 0.18, 8], [0.82, 0.84, 5], [0.62, 0.14, 5], [0.38, 0.82, 4]].forEach(([px, py, s]) => star(ctx, x + w * px, y + h * py, s));
  }
  ctx.restore();

  // 테두리(금속은 밝은 안쪽 선을 하나 더 그어 입체감을 준다)
  ctx.lineWidth = 4;
  ctx.strokeStyle = plate.kind === "rainbow" ? "#ffffff" : plate.kind === "metal" ? plate.edge : "rgba(255,255,255,0.75)";
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, r - 2);
  ctx.stroke();
  if (plate.kind === "metal") {
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    roundRect(ctx, x + 8, y + 8, w - 16, h - 16, r - 6);
    ctx.stroke();
  }

  // 글자: 숫자가 어떤 바탕에서도 보이게 어두운 외곽선을 두른다
  const ink = plate.text ?? "#ffffff";
  if (label) {
    ctx.font = BOLD(16);
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.85;
    ctx.fillText(`RATING · ${plate.name}`, x + 24, y + 38);
    ctx.globalAlpha = 1;
  }
  ctx.font = BOLD(numberSize);
  ctx.textAlign = "right";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(4, numberSize / 10);
  ctx.strokeStyle = "rgba(10,12,20,0.55)";
  const ny = label ? y + h * 0.66 : y + h * 0.5 + numberSize * 0.36;
  ctx.strokeText(rating.toLocaleString("ko-KR"), x + w - 24, ny);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(rating.toLocaleString("ko-KR"), x + w - 24, ny);
  if (sub) {
    ctx.font = BOLD(16);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(10,12,20,0.45)";
    ctx.strokeText(sub, x + w - 24, y + h - 22);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(sub, x + w - 24, y + h - 22);
  }
  ctx.textAlign = "left";
}

// 레이팅 색 단계(다음 단계까지 몇 점 남았는지 보여 줄 때 쓴다)
const RATING_STEPS = [
  [1000, "파랑"], [2000, "초록"], [4000, "노랑"], [7000, "빨강"], [10000, "보라"],
  [12000, "동"], [13000, "은"], [14000, "금"], [14500, "백금"], [15000, "무지개"],
];

const sumOf = (list) => list.reduce((a, e) => a + (e.rating || 0), 0);

function nextStepText(rating) {
  const next = RATING_STEPS.find(([min]) => rating < min);
  return next ? `${next[1]}까지 +${(next[0] - rating).toLocaleString("ko-KR")}` : "최고 단계(무지개)";
}

function footer(ctx, H, handle) {
  ctx.font = REG(13);
  ctx.fillStyle = MUTED;
  ctx.fillText("maishift(maimai.shiftpsh.com) 제공 · SEGA와 무관한 비공식 기능", PAD, H - 20);
  ctx.textAlign = "right";
  ctx.font = BOLD(13);
  ctx.fillText(`Chiyumi · maishift @${handle}`, W - PAD, H - 20);
  ctx.textAlign = "left";
}

function titlePill(ctx, title, x, y, maxW) {
  if (!title?.text) return;
  ctx.font = BOLD(15);
  const t = fitText(ctx, title.text, maxW);
  const tw = ctx.measureText(t).width + 24;
  roundRect(ctx, x, y, tw, 30, 15);
  ctx.fillStyle = paint(ctx, TITLE_TIER[title.tier] ?? TITLE_TIER.NORMAL, x, y, tw);
  ctx.fill();
  ctx.fillStyle = "#151515";
  ctx.textBaseline = "middle";
  ctx.fillText(t, x + 12, y + 15.5);
  ctx.textBaseline = "alphabetic";
}

function chip(ctx, text, x, y, { bg = "#2b3145", fg = TEXT } = {}) {
  ctx.font = BOLD(16);
  const w = ctx.measureText(text).width + 26;
  roundRect(ctx, x, y, w, 34, 10);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 13, y + 17.5);
  ctx.textBaseline = "alphabetic";
  return w;
}

function statTile(ctx, x, y, w, h, label, value, sub) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.font = BOLD(14);
  ctx.fillStyle = MUTED;
  ctx.fillText(label, x + 18, y + 28);
  ctx.font = BOLD(30);
  ctx.fillStyle = TEXT;
  ctx.fillText(value, x + 18, y + 66);
  if (sub) {
    ctx.font = REG(13);
    ctx.fillStyle = MUTED;
    ctx.fillText(sub, x + 18, y + 90);
  }
}

// ---- 요약 카드(처음 화면): 한눈에 보는 플레이어 정보. 가로로 넓어서 디스코드에서도 크게 보인다.
function renderSummary({ profile, handle, entries, updatedText }) {
  const H = 430;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const p = profile || {};
  const rating = p.rating ?? 0;
  const plate = plateOf(rating);

  // 배경: 어두운 바탕에 레이팅 틀 색을 살짝 비춘다
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 220, 120, 10, W - 220, 120, 520);
  glow.addColorStop(0, plate.kind === "rainbow" ? "#7a5cff48" : `${plate.colors[1]}48`);
  glow.addColorStop(1, "#00000000");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 왼쪽: 이름·칭호·단·클래스
  ctx.font = BOLD(16);
  ctx.fillStyle = "#3cc8e6";
  ctx.fillText("maimai DX", PAD + 8, 58);
  ctx.font = BOLD(60);
  ctx.fillStyle = TEXT;
  ctx.fillText(fitText(ctx, String(p.name || handle).normalize("NFKC"), 640), PAD + 4, 128);
  titlePill(ctx, p.title, PAD + 8, 146, 600);

  let cx = PAD + 8;
  const dan = DAN[p.courseRank];
  if (dan) cx += chip(ctx, dan, cx, 196) + 10;
  if (p.classRank) cx += chip(ctx, p.classRank, cx, 196) + 10;
  const meta = [p.playCount?.total != null ? `플레이 ${p.playCount.total.toLocaleString("ko-KR")}회` : "", updatedText ? `${updatedText} 갱신` : ""]
    .filter(Boolean)
    .join("  ·  ");
  ctx.font = REG(15);
  ctx.fillStyle = "#c3c8d8";
  ctx.fillText(meta, cx + 6, 219);

  // 오른쪽: 레이팅 구간마다 디자인이 다른 틀
  const bw = 360;
  drawRatingPlate(ctx, W - PAD - bw, 40, bw, 200, rating, { sub: nextStepText(rating) });

  // 아래: 숫자 네 칸
  const fresh = entries.filter((e) => e.frame === "new");
  const old = entries.filter((e) => e.frame === "old");
  const all = [...fresh, ...old];
  const minOf = (list) => (list.length ? Math.min(...list.map((e) => e.rating || 0)) : 0);
  const count = (fn) => all.filter(fn).length;
  const tileW = (W - PAD * 2 - 16 * 3) / 4;
  const ty = 262;
  statTile(ctx, PAD, ty, tileW, 112, `신곡 ${fresh.length}곡 (최신 버전) 합`, sumOf(fresh).toLocaleString("ko-KR"), `대상곡 최저 레이트 ${minOf(fresh)}`);
  statTile(ctx, PAD + (tileW + 16), ty, tileW, 112, `구곡 ${old.length}곡 (이전 버전) 합`, sumOf(old).toLocaleString("ko-KR"), `대상곡 최저 레이트 ${minOf(old)}`);
  statTile(ctx, PAD + (tileW + 16) * 2, ty, tileW, 112, "대상곡 SSS+", `${count((e) => e.grade === "SSS+")} / ${all.length}`, `SSS 이상 ${count((e) => e.grade.startsWith("SSS"))}곡`);
  statTile(
    ctx,
    PAD + (tileW + 16) * 3,
    ty,
    tileW,
    112,
    "대상곡 AP · FC",
    `${count((e) => e.combo.startsWith("AP"))} · ${count((e) => e.combo.startsWith("FC") || e.combo.startsWith("AP"))}`,
    "AP 곡 · FC 이상 곡",
  );

  footer(ctx, H, handle);
  return canvas.toBuffer("image/png");
}

// ---- 목록 카드: 신곡 15 또는 구곡 35만 크게
function renderFrame({ profile, handle, entries, frame }) {
  const list = entries.filter((e) => e.frame === frame);
  const label = frame === "new" ? `신곡 ${list.length} · 최신 버전` : `구곡 ${list.length} · 이전 버전`;
  const top = 96;
  const H = top + Math.ceil(list.length / COLS) * (CELL_H + GAP) + 50;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const p = profile || {};
  ctx.font = BOLD(30);
  ctx.fillStyle = TEXT;
  ctx.fillText(`${label} 레이팅 대상곡`, PAD, 52);
  ctx.font = REG(16);
  ctx.fillStyle = MUTED;
  ctx.fillText(`${String(p.name || handle).normalize("NFKC")} · 레이트 합 ${sumOf(list).toLocaleString("ko-KR")} · ? = 상수 추정`, PAD, 80);
  drawRatingPlate(ctx, W - PAD - 210, 18, 210, 64, p.rating ?? 0, { label: false, numberSize: 34 });

  list.forEach((e, i) => drawCell(ctx, e, PAD + (i % COLS) * (CELL_W + GAP), top + Math.floor(i / COLS) * (CELL_H + GAP)));
  footer(ctx, H, handle);
  return canvas.toBuffer("image/png");
}

module.exports = { renderSummary, renderFrame };
