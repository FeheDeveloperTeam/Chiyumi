// 아케이드 게임(마이마이 DX·츄니즘) 카드 이미지 — /전적검색 → 아케이드 게임.
//   renderSummary: 처음 화면의 가로형 요약 카드(이름·칭호·칩·레이팅 틀·숫자 네 칸)
//   renderFrame:   레이팅 대상곡 목록 카드(곡마다 난이도 색 띠·순위·곡명·난이도·점수·랭크·배지·레이트)
//   레이팅 틀은 구간마다 다른 치유미 자체 디자인이다(SEGA 게임 그림·레이아웃은 쓰지 않음).
//   maishift·ChuniSupport 약관(게임 이미지 복제 게시 금지, 비공식·출처 표시) 때문에 자켓·아이콘은 그리지 않고 출처를 적는다.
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

// 칭호 색(두 게임 공통 이름으로 받는다)
const TITLE_TIER = { NORMAL: "#8b92a6", BRONZE: "#c8875a", SILVER: "#c9d0da", GOLD: "#f5c542", PLATINA: "#bfe6ff", RAINBOW: "rainbow" };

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

function badge(ctx, text, x, y, color, fg = "#111") {
  ctx.font = BOLD(12);
  const w = ctx.measureText(text).width + 12;
  roundRect(ctx, x, y, w, 19, 9);
  ctx.fillStyle = paint(ctx, color, x, y, w);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 6, y + 10);
  ctx.textBaseline = "alphabetic";
  return w;
}

const gradeColor = (grade) => (grade.startsWith("SSS") ? "#ffd86b" : grade.startsWith("SS") ? "#f5c542" : grade.startsWith("S") ? "#e8d27a" : MUTED);

// cell: { color, rank, ratingText, title, diffLabel, scoreText, grade, badges: [{ text, color, fg }] }
function drawCell(ctx, cell, x, y) {
  const color = cell.color ?? "#888";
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
  ctx.font = BOLD(13);
  ctx.fillStyle = MUTED;
  ctx.fillText(`#${cell.rank}`, left, y + 22);
  ctx.font = BOLD(22);
  ctx.fillStyle = TEXT;
  ctx.textAlign = "right";
  ctx.fillText(cell.ratingText, x + CELL_W - 12, y + 26);
  ctx.textAlign = "left";

  ctx.font = BOLD(15);
  ctx.fillStyle = TEXT;
  ctx.fillText(fitText(ctx, cell.title, CELL_W - 30), left, y + 47);

  ctx.font = BOLD(12);
  ctx.fillStyle = color;
  ctx.fillText(cell.diffLabel, left, y + 66);

  ctx.font = BOLD(17);
  ctx.fillStyle = TEXT;
  ctx.fillText(cell.scoreText, left, y + 89);
  const sw = ctx.measureText(cell.scoreText).width;
  ctx.font = BOLD(13);
  ctx.fillStyle = gradeColor(cell.grade);
  ctx.fillText(cell.grade, left + sw + 6, y + 89);

  let bx = left;
  for (const b of cell.badges || []) bx += badge(ctx, b.text, bx, y + CELL_H - 28, b.color, b.fg) + 6;
}

// ---- 레이팅 틀
//   flat: 색 그라데이션 + 사선 줄무늬·물방울 / metal: 금속 광택 + 반사광 + 입체 테두리 / rainbow: 무지개 + 반짝이 별
//   rainbowEx: 더 짙은 무지개 + 금빛 테두리 + 별 더 많이(최고 구간)
// plates: [{ min, name, kind, colors?, edge?, text? }] (높은 구간부터)
const plateOf = (plates, rating) => plates.find((p) => rating >= p.min) ?? plates[plates.length - 1];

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

function drawRatingPlate(ctx, x, y, w, h, plate, ratingText, { label = true, sub = null, numberSize = 80 } = {}) {
  const r = Math.min(22, h / 4);
  const rainbowLike = plate.kind === "rainbow" || plate.kind === "rainbowEx";
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();

  if (rainbowLike) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    const stops =
      plate.kind === "rainbowEx"
        ? ["#ff3d6e", "#ff8a2b", "#ffd23a", "#3be07a", "#2bb8ff", "#7a5cff", "#ff4fd2"]
        : ["#ff7a8a", "#ffb36b", "#ffe66b", "#7dffa1", "#6bd5ff", "#a78bff", "#ff8bd8"];
    stops.forEach((c, i, a) => g.addColorStop(i / (a.length - 1), c));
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
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    const stars = [[0.05, 0.82, 8], [0.2, 0.7, 5], [0.9, 0.18, 8], [0.82, 0.84, 5], [0.62, 0.14, 5], [0.38, 0.82, 4]];
    if (plate.kind === "rainbowEx") stars.push([0.72, 0.5, 6], [0.48, 0.32, 4], [0.95, 0.6, 5]);
    stars.forEach(([px, py, s]) => star(ctx, x + w * px, y + h * py, s));
  }
  ctx.restore();

  ctx.lineWidth = 4;
  ctx.strokeStyle = plate.kind === "rainbowEx" ? "#ffe27a" : rainbowLike ? "#ffffff" : plate.kind === "metal" ? plate.edge : "rgba(255,255,255,0.75)";
  roundRect(ctx, x + 2, y + 2, w - 4, h - 4, r - 2);
  ctx.stroke();
  if (plate.kind === "metal" || plate.kind === "rainbowEx") {
    ctx.lineWidth = 2;
    ctx.strokeStyle = plate.kind === "rainbowEx" ? "rgba(255,226,122,0.7)" : "rgba(0,0,0,0.25)";
    roundRect(ctx, x + 8, y + 8, w - 16, h - 16, r - 6);
    ctx.stroke();
  }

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
  ctx.strokeText(ratingText, x + w - 24, ny);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(ratingText, x + w - 24, ny);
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

// 다음 구간까지 남은 값(plates는 높은 구간부터, format은 숫자 표기)
function nextStepText(plates, rating, format) {
  const next = [...plates].reverse().find((p) => rating < p.min);
  return next ? `${next.name}까지 +${format(next.min - rating)}` : `최고 단계(${plates[0].name})`;
}

function footer(ctx, H, source, right) {
  ctx.font = REG(13);
  ctx.fillStyle = MUTED;
  ctx.fillText(`${source} 제공 · SEGA와 무관한 비공식 기능`, PAD, H - 20);
  ctx.textAlign = "right";
  ctx.font = BOLD(13);
  ctx.fillText(right, W - PAD, H - 20);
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

function chip(ctx, text, x, y) {
  ctx.font = BOLD(16);
  const w = ctx.measureText(text).width + 26;
  roundRect(ctx, x, y, w, 34, 10);
  ctx.fillStyle = "#2b3145";
  ctx.fill();
  ctx.fillStyle = TEXT;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 13, y + 17.5);
  ctx.textBaseline = "alphabetic";
  return w;
}

function statTile(ctx, x, y, w, h, tile) {
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.font = BOLD(14);
  ctx.fillStyle = MUTED;
  ctx.fillText(fitText(ctx, tile.label, w - 30), x + 18, y + 28);
  ctx.font = BOLD(30);
  ctx.fillStyle = TEXT;
  ctx.fillText(tile.value, x + 18, y + 66);
  if (tile.sub) {
    ctx.font = REG(13);
    ctx.fillStyle = MUTED;
    ctx.fillText(fitText(ctx, tile.sub, w - 30), x + 18, y + 90);
  }
}

// ---- 요약 카드
// s: { gameLabel, accent, name, title, chips[], meta, plate, ratingText, nextText, tiles[4], source, footerRight }
function renderSummary(s) {
  const H = 430;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 220, 120, 10, W - 220, 120, 520);
  glow.addColorStop(0, s.plate.kind.startsWith("rainbow") ? "#7a5cff48" : `${s.plate.colors[1]}48`);
  glow.addColorStop(1, "#00000000");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.font = BOLD(16);
  ctx.fillStyle = s.accent;
  ctx.fillText(s.gameLabel, PAD + 8, 58);
  ctx.font = BOLD(60);
  ctx.fillStyle = TEXT;
  ctx.fillText(fitText(ctx, s.name, 640), PAD + 4, 128);
  titlePill(ctx, s.title, PAD + 8, 146, 600);

  let cx = PAD + 8;
  for (const c of s.chips || []) cx += chip(ctx, c, cx, 196) + 10;
  ctx.font = REG(15);
  ctx.fillStyle = "#c3c8d8";
  ctx.fillText(fitText(ctx, s.meta || "", 760 - cx), cx + 6, 219);

  const bw = 360;
  drawRatingPlate(ctx, W - PAD - bw, 40, bw, 200, s.plate, s.ratingText, { sub: s.nextText });

  const tileW = (W - PAD * 2 - 16 * 3) / 4;
  s.tiles.slice(0, 4).forEach((t, i) => statTile(ctx, PAD + (tileW + 16) * i, 262, tileW, 112, t));

  footer(ctx, H, s.source, s.footerRight);
  return canvas.toBuffer("image/png");
}

// ---- 목록 카드
// f: { heading, subtitle, cells[], plate, ratingText, source, footerRight }
function renderFrame(f) {
  const top = 96;
  const H = top + Math.ceil(f.cells.length / COLS) * (CELL_H + GAP) + 50;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  ctx.font = BOLD(30);
  ctx.fillStyle = TEXT;
  ctx.fillText(f.heading, PAD, 52);
  ctx.font = REG(16);
  ctx.fillStyle = MUTED;
  ctx.fillText(fitText(ctx, f.subtitle, W - PAD * 2 - 240), PAD, 80);
  drawRatingPlate(ctx, W - PAD - 210, 18, 210, 64, f.plate, f.ratingText, { label: false, numberSize: 34 });

  f.cells.forEach((c, i) => drawCell(ctx, c, PAD + (i % COLS) * (CELL_W + GAP), top + Math.floor(i / COLS) * (CELL_H + GAP)));
  footer(ctx, H, f.source, f.footerRight);
  return canvas.toBuffer("image/png");
}

module.exports = { renderSummary, renderFrame, plateOf, nextStepText };
