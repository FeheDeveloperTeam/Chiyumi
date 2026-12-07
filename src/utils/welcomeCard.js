// 입퇴장 이미지 카드(한눈에 보이게): 왼쪽 큰 프로필 사진, 오른쪽 큰 제목·이름·「N번째 멤버!」 스티커,
// 아래 말풍선(입퇴장 문구) + 그림 아이콘이 붙은 정보 칩. PNG 테마 4가지(색종이·발자국 장식)와
// 움직이는 GIF 템플릿 4가지(벚꽃 흩날림·눈 오는 날·축하 파티·반짝이는 별밤, animated 키).
// 카드를 켜면 알림은 글·임베드 없이 이 이미지 한 장으로만 나간다.
// 카드 제목·작은 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 쓸 수 있다.
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const { boldBase64, regularBase64 } = require("../assets/fontData");

if (!GlobalFonts.has("Plex Bold")) GlobalFonts.register(Buffer.from(boldBase64, "base64"), "Plex Bold");
if (!GlobalFonts.has("Plex Regular")) GlobalFonts.register(Buffer.from(regularBase64, "base64"), "Plex Regular");

const WIDTH = 1024;
const AV_R = 140; // 프로필 사진 반지름(지름 280)

// bg: 배경 그라데이션, blob: 은은한 원, text: 제목, stroke: 제목 테두리, name: 이름, sub: 작은 글자,
// ring: 프로필 테두리·칩 테두리, deco: 발자국·반짝이, accent/accentText: 스티커, bubble/bubbleText: 말풍선
const THEMES = {
  cream: {
    label: "크림(기본)", bg: ["#fff6ea", "#f3d9b1"], blob: "#ffffff", text: "#6b4a3a", stroke: "#ffffff", name: "#4a3226", sub: "#8a6a55",
    ring: "#e1aa74", deco: "#e1aa74", accent: "#ff9f43", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#4a3226",
  },
  pink: {
    label: "벚꽃 핑크", premium: true, bg: ["#ffe3e8", "#f8b9c6"], blob: "#fff4f6", text: "#8a3c50", stroke: "#ffffff", name: "#5e2333", sub: "#a35a6c",
    ring: "#ff8fab", deco: "#ff8fab", accent: "#ff5d8f", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#5e2333",
  },
  night: {
    label: "밤하늘", premium: true, bg: ["#1f1b2e", "#3a2f5b"], blob: "#5a4a8a", text: "#ffffff", stroke: "#2a2342", name: "#f1ecff", sub: "#c9bdf5",
    ring: "#b9a6ff", deco: "#d9ceff", accent: "#ffd166", accentText: "#2a2342", bubble: "#4a3d78", bubbleText: "#ffffff",
  },
  mint: {
    label: "민트", premium: true, bg: ["#e6fff6", "#a8e6cf"], blob: "#ffffff", text: "#2f5d50", stroke: "#ffffff", name: "#1f4238", sub: "#4f7f71",
    ring: "#4fc3a1", deco: "#4fc3a1", accent: "#16a596", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#1f4238",
  },
  // ── GIF 템플릿(움직이는 카드, 전부 유료) — animated: 아래 EFFECTS 이름
  sakura: {
    label: "벚꽃 흩날림", premium: true, animated: "sakura", bg: ["#fff1f4", "#ffc4d3"], blob: "#ffffff", text: "#c2416a", stroke: "#ffffff", name: "#5e2333", sub: "#a35a6c",
    ring: "#ff8fab", deco: "#ff8fab", accent: "#ff5d8f", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#5e2333",
  },
  snow: {
    label: "눈 오는 날", premium: true, animated: "snow", bg: ["#eaf4ff", "#b7d4f7"], blob: "#ffffff", text: "#2f5f9e", stroke: "#ffffff", name: "#1f3a5f", sub: "#56739a",
    ring: "#7fb2f0", deco: "#7fb2f0", accent: "#4a8fe7", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#1f3a5f",
  },
  party: {
    label: "축하 파티", premium: true, animated: "party", bg: ["#fff9e6", "#ffd59a"], blob: "#ffffff", text: "#e0602f", stroke: "#ffffff", name: "#4a3226", sub: "#8a6a55",
    ring: "#ffb347", deco: "#ffb347", accent: "#7b5cff", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#4a3226",
  },
  starry: {
    label: "반짝이는 별밤", premium: true, animated: "stars", bg: ["#10163a", "#3b2a70"], blob: "#4b3d8f", text: "#ffffff", stroke: "#1c1747", name: "#f1ecff", sub: "#c9bdf5",
    ring: "#ffd166", deco: "#d9ceff", accent: "#ffd166", accentText: "#1c1747", bubble: "#3b3278", bubbleText: "#ffffff",
  },
};

// 크림만 무료, 나머지(premium: true, GIF 템플릿 포함)는 「입퇴장카드」 유료 이용권이 있는 서버만 쓴다(premium.js hasWelcomeCardPass).
const FREE_THEME = "cream";
const isPremiumTheme = (theme) => Boolean(THEMES[theme]?.premium);

// 작은 문구(joinSub·leaveSub)는 기본으로 비워 둔다(「N번째 멤버!」는 스티커로 따로 보여 줌)
const DEFAULT_CARD = {
  theme: "cream",
  joinTitle: "환영해요!",
  joinSub: "",
  leaveTitle: "안녕히 가세요",
  leaveSub: "",
};

const CONFETTI_COLORS = ["#ff6b6b", "#ffd93d", "#6bcb77", "#4d96ff", "#c77dff", "#ff9f43"];
// [x, y, 모양(0 네모·1 동그라미·2 별), 색, 회전, 크기] — 글자 자리를 피해 가장자리에 흩뿌림
const CONFETTI = [
  [372, 46, 0, 0, 0.5, 14], [470, 28, 1, 1, 0, 8], [560, 52, 2, 2, 0, 12], [665, 26, 0, 3, 1.1, 12], [760, 48, 1, 4, 0, 9],
  [860, 30, 0, 5, 0.3, 13], [960, 58, 2, 1, 0, 14], [994, 150, 0, 2, 0.9, 12], [990, 260, 1, 0, 0, 9], [372, 352, 0, 4, 1.3, 12],
  [30, 120, 1, 3, 0, 10], [26, 300, 0, 1, 0.6, 13], [404, 210, 2, 5, 0, 10],
];

function fillCardText(template, { name, guildName, memberCount }) {
  return String(template ?? "")
    .replaceAll("{이름}", name)
    .replaceAll("{유저}", name)
    .replaceAll("{서버}", guildName)
    .replaceAll("{인원}", String(memberCount));
}

// 카드에 쓰는 글자에서 그림 글자(이모지)는 뺀다(카드 글꼴에 없어서 네모로 나옴)
function cleanText(text) {
  return String(text ?? "")
    .replace(/\p{Extended_Pictographic}|️|‍/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function drawPaw(ctx, x, y, scale, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const t of [[-22, -22, 7.5], [-2, -30, 8], [18, -24, 7.5], [30, -6, 6.5]]) {
    ctx.beginPath();
    ctx.ellipse(t[0], t[1], t[2], t[2] * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function sparklePath(ctx, x, y, size) {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.quadraticCurveTo(x + size * 0.18, y - size * 0.18, x + size, y);
  ctx.quadraticCurveTo(x + size * 0.18, y + size * 0.18, x, y + size);
  ctx.quadraticCurveTo(x - size * 0.18, y + size * 0.18, x - size, y);
  ctx.quadraticCurveTo(x - size * 0.18, y - size * 0.18, x, y - size);
}

function drawSparkle(ctx, x, y, size, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  sparklePath(ctx, x, y, size);
  ctx.fill();
  ctx.restore();
}

function drawConfetti(ctx, x, y, kind, color, rot, size) {
  ctx.save();
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = color;
  ctx.translate(x, y);
  ctx.rotate(rot);
  if (kind === 0) ctx.fillRect(-size / 2, -size / 4, size, size / 2);
  else if (kind === 1) {
    ctx.beginPath();
    ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    sparklePath(ctx, 0, 0, size);
    ctx.fill();
  }
  ctx.restore();
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 글자가 넘치면 줄여서 한 줄에 맞춘다
function fitFont(ctx, text, maxWidth, size, family, min = 16) {
  let s = size;
  do {
    ctx.font = `${s}px "${family}"`;
    if (ctx.measureText(text).width <= maxWidth) break;
    s -= 2;
  } while (s > min);
  return s;
}

function ellipsize(text, max) {
  const chars = [...String(text)];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}

// 폭에 맞게 …으로 자른다
function clipToWidth(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let chars = [...text];
  while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > maxWidth) chars = chars.slice(0, -1);
  return `${chars.join("")}…`;
}

// 한 줄에 안 들어가면 띄어쓰기(없으면 글자) 단위로 줄을 나눈다. 줄 수를 넘으면 마지막 줄 끝을 …으로
function wrapText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let rest = [...text];
  while (rest.length && lines.length < maxLines) {
    if (ctx.measureText(rest.join("")).width <= maxWidth) {
      lines.push(rest.join(""));
      rest = [];
      break;
    }
    let cut = 1;
    while (cut < rest.length && ctx.measureText(rest.slice(0, cut + 1).join("")).width <= maxWidth) cut += 1;
    const space = rest.slice(0, cut + 1).lastIndexOf(" ");
    if (space > cut * 0.5) cut = space;
    lines.push(rest.slice(0, cut).join("").trim());
    rest = rest.slice(cut);
    while (rest[0] === " ") rest.shift();
  }
  if (rest.length && lines.length) lines[lines.length - 1] = clipToWidth(ctx, `${lines[lines.length - 1]}…`, maxWidth);
  return lines;
}

async function loadAvatar(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await loadImage(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;
  }
}

// 정보 칩 아이콘(이모지 대신 선으로 그림). x, y는 가운데
function drawIcon(ctx, kind, x, y, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "calendar") {
    roundedRect(ctx, x - 11, y - 9, 22, 20, 4);
    ctx.stroke();
    ctx.fillRect(x - 11, y - 9, 22, 6);
    ctx.beginPath();
    ctx.moveTo(x - 5, y - 13);
    ctx.lineTo(x - 5, y - 7);
    ctx.moveTo(x + 5, y - 13);
    ctx.lineTo(x + 5, y - 7);
    ctx.stroke();
  } else if (kind === "door") {
    ctx.beginPath();
    ctx.moveTo(x - 9, y + 11);
    ctx.lineTo(x - 9, y - 6);
    ctx.arcTo(x - 9, y - 12, x, y - 12, 6);
    ctx.arcTo(x + 9, y - 12, x + 9, y - 6, 6);
    ctx.lineTo(x + 9, y + 11);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 4, y + 1, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "mail") {
    roundedRect(ctx, x - 12, y - 8, 24, 17, 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 11, y - 6);
    ctx.lineTo(x, y + 2);
    ctx.lineTo(x + 11, y - 6);
    ctx.stroke();
  } else if (kind === "clock") {
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 5, y + 3);
    ctx.stroke();
  } else {
    // people
    ctx.beginPath();
    ctx.arc(x - 5, y - 5, 4.5, 0, Math.PI * 2);
    ctx.arc(x + 7, y - 4, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - 5, y + 11, 8.5, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + 8, y + 11, 6.5, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

const MSG_FONT = 28;
const MSG_LINE = 40;
const BUBBLE_X = 40;
const BUBBLE_PAD = 22;
const CHIP_H = 52;
const CHIP_GAP = 12;
const ICON_W = 30;

// 정보 칩 크기·줄 나누기
function layoutChips(ctx, info, maxWidth) {
  const chips = info.map(({ icon, label, value }) => {
    ctx.font = '20px "Plex Regular"';
    const lw = ctx.measureText(label).width;
    ctx.font = '22px "Plex Bold"';
    const room = maxWidth - (18 + ICON_W + 8 + lw + 10 + 20);
    const v = clipToWidth(ctx, value, Math.max(room, 40));
    const vw = ctx.measureText(v).width;
    return { icon, label, value: v, lw, w: 18 + ICON_W + 8 + lw + 10 + vw + 20 };
  });
  const rows = [];
  for (const chip of chips) {
    const row = rows[rows.length - 1];
    if (row && row.w + CHIP_GAP + chip.w <= maxWidth) {
      row.items.push(chip);
      row.w += CHIP_GAP + chip.w;
    } else rows.push({ items: [chip], w: chip.w });
  }
  return rows;
}

// 스티커 글자: [앞, 큰 숫자, 뒤]
function badgeParts({ join, memberCount, joinedAt }) {
  if (join) return ["", String(memberCount ?? "?"), "번째 멤버!"];
  if (joinedAt) {
    const days = Math.max(1, Math.floor((Date.now() - joinedAt) / 86400000) + 1);
    return ["함께한 지 ", String(days), "일"];
  }
  return ["", "", "또 만나요!"];
}

// ── 그리기: 카드 한 장을 「배경」(배경색·원·발자국) → (움직이는 장식) → 「앞」(사진·글자·말풍선·칩) → 스티커 순서로 그린다.
// PNG 테마는 한 번만 그리고, GIF 테마는 배경·앞을 한 번 그려 두고 프레임마다 장식과 스티커만 다시 그린다.

// 글자·칩 배치와 프로필 사진을 미리 준비한다
async function planCard({
  type, avatarUrl, displayName, username, guildName, memberCount, card, message = "", info = [], tag = null, joinedAt = null,
}) {
  const settings = { ...DEFAULT_CARD, ...(card ?? {}) };
  const theme = THEMES[settings.theme] ?? THEMES.cream;
  const join = type !== "leave";
  const shownName = cleanText(displayName) || cleanText(username) || "멤버";
  const vars = { name: shownName, guildName: cleanText(guildName), memberCount };
  const title = cleanText(fillCardText(join ? settings.joinTitle : settings.leaveTitle, vars)) || (join ? "환영해요!" : "안녕히 가세요");
  const sub = ellipsize(cleanText(fillCardText(join ? settings.joinSub : settings.leaveSub, vars)), 40);
  const cleanInfo = (info ?? [])
    .map(({ icon, label, value }) => ({ icon, label: cleanText(label), value: cleanText(value) || "-" }))
    .filter((item) => item.label);

  // 높이 정하기: 위(사진·제목) + 말풍선 + 칩
  const measure = createCanvas(1, 1).getContext("2d");
  const innerW = WIDTH - BUBBLE_X * 2 - BUBBLE_PAD * 2;
  measure.font = `${MSG_FONT}px "Plex Bold"`;
  const text = cleanText(message);
  const lines = text ? wrapText(measure, text, innerW, 2) : [];
  const rows = layoutChips(measure, cleanInfo, WIDTH - BUBBLE_X * 2);
  const topH = sub ? 420 : 390;
  const bubbleTop = topH + 8;
  const bubbleH = lines.length ? BUBBLE_PAD * 2 + lines.length * MSG_LINE : 0;
  const chipsTop = bubbleTop + bubbleH + (bubbleH ? 18 : 0);
  const chipsH = rows.length ? rows.length * CHIP_H + (rows.length - 1) * CHIP_GAP : 0;
  const height = lines.length || rows.length ? chipsTop + chipsH + 34 - (rows.length ? 0 : 18) : topH + 10;

  const acx = 222;
  const acy = Math.round(topH / 2) + 4;
  const colX = 430;
  const colW = WIDTH - colX - 44;
  const yOff = acy - 199;

  // 스티커(살짝 기울인 알약 모양): 입장 「24번째 멤버!」, 퇴장 「함께한 지 N일」
  const [pre, big, post] = badgeParts({ join, memberCount, joinedAt });
  measure.font = '30px "Plex Bold"';
  const preW = pre ? measure.measureText(pre).width : 0;
  const postW = measure.measureText(post).width;
  measure.font = '50px "Plex Bold"';
  const bigW = big ? measure.measureText(big).width + 4 : 0;
  const badge = { pre, big, post, preW, bigW, w: preW + bigW + postW + 64, h: 76, x: colX, y: yOff + 276 };

  return {
    theme, join, shownName, username, title, sub, tag, lines, rows, topH, bubbleTop, bubbleH, chipsTop, height,
    acx, acy, colX, colW, yOff, badge, avatar: await loadAvatar(avatarUrl),
  };
}

function clipCard(ctx, plan) {
  roundedRect(ctx, 0, 0, WIDTH, plan.height, 36);
  ctx.clip();
}

// 배경 + 은은한 원 + 발자국
function drawBackdrop(ctx, plan) {
  const { theme, height, topH } = plan;
  const bg = ctx.createLinearGradient(0, 0, WIDTH, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, height);
  for (const [x, y, r, a] of [[230, 200, 250, 0.35], [WIDTH - 60, height - 20, 220, 0.3], [WIDTH * 0.7, 10, 130, 0.22]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = theme.blob;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  drawPaw(ctx, WIDTH - 90, topH - 60, 1.2, theme.deco, 0.18);
  drawPaw(ctx, WIDTH - 170, topH - 20, 0.75, theme.deco, 0.14);
}

// 프로필 사진·표시·제목·이름·작은 문구·말풍선·정보 칩(스티커 빼고 전부)
function drawForeground(ctx, plan) {
  const { theme, join, acx, acy, colX, colW, yOff, avatar } = plan;

  // 프로필 사진(크게, 흰 테두리 + 테마 테두리 + 그림자)
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;
  ctx.beginPath();
  ctx.arc(acx, acy, AV_R + 16, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(acx, acy, AV_R + 9, 0, Math.PI * 2);
  ctx.fillStyle = theme.ring;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(acx, acy, AV_R, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) ctx.drawImage(avatar, acx - AV_R, acy - AV_R, AV_R * 2, AV_R * 2);
  else {
    ctx.fillStyle = theme.bg[1];
    ctx.fillRect(acx - AV_R, acy - AV_R, AV_R * 2, AV_R * 2);
  }
  ctx.restore();
  // 입장(+)·퇴장(−) 배지
  const bx = acx + AV_R * 0.74;
  const by = acy + AV_R * 0.74;
  ctx.beginPath();
  ctx.arc(bx, by, 34, 0, Math.PI * 2);
  ctx.fillStyle = join ? "#3cc47c" : "#ef5f5f";
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(bx - 13, by);
  ctx.lineTo(bx + 13, by);
  if (join) {
    ctx.moveTo(bx, by - 13);
    ctx.lineTo(bx, by + 13);
  }
  ctx.stroke();

  // 왼쪽 위 작은 표시(테스트·미리보기)
  if (plan.tag) {
    const label = cleanText(plan.tag);
    ctx.font = '20px "Plex Bold"';
    const w = ctx.measureText(label).width + 32;
    roundedRect(ctx, 24, 22, w, 38, 19);
    ctx.fillStyle = theme.text;
    ctx.fill();
    ctx.fillStyle = theme.bg[0];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 24 + w / 2, 22 + 20);
  }

  // 오른쪽: 큰 제목(스티커처럼 테두리) → 이름 → @아이디 → (스티커는 따로) → 작은 문구
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  fitFont(ctx, plan.title, colW - 12, 84, "Plex Bold", 36);
  const titleText = clipToWidth(ctx, plan.title, colW - 12);
  ctx.lineJoin = "round";
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.12)";
  ctx.shadowOffsetY = 5;
  ctx.lineWidth = 14;
  ctx.strokeStyle = theme.stroke;
  ctx.strokeText(titleText, colX + 6, yOff + 142);
  ctx.restore();
  ctx.fillStyle = theme.text;
  ctx.fillText(titleText, colX + 6, yOff + 142);

  const name = ellipsize(plan.shownName, 18);
  fitFont(ctx, name, colW, 54, "Plex Bold", 28);
  ctx.fillStyle = theme.name;
  ctx.fillText(name, colX + 6, yOff + 214);
  const handleText = cleanText(plan.username);
  if (handleText && handleText !== plan.shownName) {
    ctx.font = '24px "Plex Regular"';
    ctx.fillStyle = theme.sub;
    ctx.fillText(clipToWidth(ctx, `@${handleText}`, colW), colX + 8, yOff + 252);
  }

  if (plan.sub) {
    ctx.textBaseline = "alphabetic";
    fitFont(ctx, plan.sub, colW, 26, "Plex Regular");
    ctx.fillStyle = theme.sub;
    ctx.fillText(plan.sub, colX + 6, yOff + 396);
  }

  // 말풍선(프로필 쪽 꼬리) — 입퇴장 문구
  const { lines, bubbleTop, bubbleH } = plan;
  if (lines.length) {
    const bw = WIDTH - BUBBLE_X * 2;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.10)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = theme.bubble;
    ctx.globalAlpha = 0.92;
    roundedRect(ctx, BUBBLE_X, bubbleTop, bw, bubbleH, 28);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(acx - 22, bubbleTop + 1);
    ctx.lineTo(acx + 6, bubbleTop - 20);
    ctx.lineTo(acx + 26, bubbleTop + 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = theme.bubbleText;
    ctx.font = `${MSG_FONT}px "Plex Bold"`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, bubbleTop + BUBBLE_PAD + MSG_LINE * i + MSG_LINE / 2));
  }

  // 정보 칩(아이콘 + 이름 + 값)
  let y = plan.chipsTop;
  for (const row of plan.rows) {
    let x = WIDTH / 2 - row.w / 2;
    for (const chip of row.items) {
      ctx.save();
      roundedRect(ctx, x, y, chip.w, CHIP_H, CHIP_H / 2);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = theme.bubble;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = theme.ring;
      ctx.stroke();
      ctx.restore();
      drawIcon(ctx, chip.icon, x + 18 + ICON_W / 2, y + CHIP_H / 2, theme.ring);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = '20px "Plex Regular"';
      ctx.fillStyle = theme.sub;
      ctx.fillText(chip.label, x + 18 + ICON_W + 8, y + CHIP_H / 2 + 1);
      ctx.font = '22px "Plex Bold"';
      ctx.fillStyle = theme.bubbleText;
      ctx.fillText(chip.value, x + 18 + ICON_W + 8 + chip.lw + 10, y + CHIP_H / 2 + 1);
      x += chip.w + CHIP_GAP;
    }
    y += CHIP_H + CHIP_GAP;
  }
}

// 스티커와 옆 반짝이. angle·scale은 GIF에서 살랑살랑 흔들 때 쓰고, twinkle(0~1)은 반짝이 크기
function drawBadge(ctx, plan, angle = -0.045, scale = 1, twinkle = 1) {
  const { theme } = plan;
  const { pre, big, post, preW, bigW, w, h, x, y } = plan.badge;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  roundedRect(ctx, -w / 2, -h / 2, w, h, h / 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, (h - 10) / 2);
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = theme.accentText;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.accentText;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let tx = -w / 2 + 32;
  if (pre) {
    ctx.font = '30px "Plex Bold"';
    ctx.fillText(pre, tx, 3);
    tx += preW;
  }
  if (big) {
    ctx.font = '50px "Plex Bold"';
    ctx.fillText(big, tx, 1);
    tx += bigW;
  }
  ctx.font = '30px "Plex Bold"';
  ctx.fillText(post, tx, 3);
  ctx.restore();
  drawSparkle(ctx, x + w + 18, y + 6, 15 * (0.7 + 0.3 * twinkle), theme.accent, 0.95);
  drawSparkle(ctx, x + w + 40, y + 40, 9 * (1 - 0.3 * twinkle), theme.accent, 0.8);
}

// ── GIF 템플릿(움직이는 테마) ─────────────────────────────────────────────
// 모든 움직임은 한 바퀴(frames장)가 끝나면 처음과 똑같아지도록(끊김 없이 반복) 주기를 정수 배로 맞춘다.
const TAU = Math.PI * 2;

// 같은 카드는 늘 같은 모양이 나오게 고정 씨앗 난수
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeParticles(count, seed, make) {
  const rand = seeded(seed);
  return Array.from({ length: count }, (_, i) => make(rand, i));
}

// 위에서 아래로 떨어지는 위치(p: 0~1 진행도) — 한 바퀴에 span만큼 정확히 내려와 이어진다
const fallY = (p, height) => -40 + p * (height + 80);

function petalPath(ctx, size) {
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.9, -size * 0.7, size * 0.75, size * 0.6, 0, size);
  ctx.bezierCurveTo(-size * 0.75, size * 0.6, -size * 0.9, -size * 0.7, 0, -size);
  ctx.moveTo(0, -size);
  ctx.closePath();
}

function snowflakePath(ctx, size) {
  ctx.beginPath();
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
    const bx = Math.cos(a) * size * 0.55;
    const by = Math.sin(a) * size * 0.55;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.7) * size * 0.3, by + Math.sin(a + 0.7) * size * 0.3);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.7) * size * 0.3, by + Math.sin(a - 0.7) * size * 0.3);
  }
}

// effect별 장식: frames(장 수)·delay(ms)·particles(만들기)·draw(ctx, 장식, 진행도 t 0~1, plan)
const EFFECTS = {
  sakura: {
    frames: 40,
    delay: 80,
    particles: () =>
      makeParticles(34, 11, (r, i) => ({
        x: r() * WIDTH, phase: r(), size: 12 + r() * 10, sway: 18 + r() * 30, swayK: 1 + Math.floor(r() * 2), spin: 1 + Math.floor(r() * 2),
        rot: r() * TAU, color: ["#ff8fab", "#ffffff", "#ff6f91", "#ffc2d1"][i % 4], front: i % 4 === 0,
      })),
    draw(ctx, p, t, plan) {
      const q = (p.phase + t) % 1;
      const x = p.x + Math.sin(TAU * (q * p.swayK + p.phase)) * p.sway;
      const y = fallY(q, plan.height);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot + TAU * t * p.spin);
      // 빙글 뒤집히는 느낌(가로 폭이 줄었다 늘었다)
      ctx.scale(0.35 + 0.65 * Math.abs(Math.cos(TAU * (t * p.spin + p.phase))), 1);
      ctx.globalAlpha = p.front ? 0.9 : 1;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = "rgba(214,72,118,0.35)";
      ctx.lineWidth = 1.5;
      petalPath(ctx, p.front ? p.size * 0.8 : p.size);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
  },
  snow: {
    frames: 48,
    delay: 80,
    particles: () =>
      makeParticles(46, 23, (r, i) => ({
        x: r() * WIDTH, phase: r(), size: 3 + r() * 6, sway: 8 + r() * 18, swayK: 1 + Math.floor(r() * 2), flake: i % 7 === 0,
        rot: r() * TAU, front: i % 5 === 0,
      })),
    draw(ctx, p, t, plan) {
      const q = (p.phase + t) % 1;
      const x = p.x + Math.sin(TAU * (q * p.swayK + p.phase)) * p.sway;
      const y = fallY(q, plan.height);
      ctx.save();
      ctx.translate(x, y);
      if (p.flake) {
        ctx.rotate(p.rot + TAU * t);
        ctx.strokeStyle = "#ffffff";
        ctx.shadowColor = "rgba(60,110,190,0.55)";
        ctx.shadowBlur = 4;
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.globalAlpha = 0.95;
        snowflakePath(ctx, p.size * 2.2);
        ctx.stroke();
      } else {
        ctx.globalAlpha = p.front ? 0.8 : 0.95;
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(60,110,190,0.55)";
        ctx.shadowBlur = 5;
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    },
  },
  party: {
    frames: 40,
    delay: 70,
    particles: () =>
      makeParticles(40, 37, (r, i) => ({
        x: r() * WIDTH, phase: r(), size: 10 + r() * 8, sway: 10 + r() * 22, swayK: 1 + Math.floor(r() * 2), spin: 1 + Math.floor(r() * 3),
        speed: 1 + (i % 3 === 0 ? 1 : 0), kind: i % 3, rot: r() * TAU, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], front: i % 4 === 0,
      })),
    draw(ctx, p, t, plan) {
      const q = (p.phase + t * p.speed) % 1;
      const x = p.x + Math.sin(TAU * (q * p.swayK + p.phase)) * p.sway;
      const y = fallY(q, plan.height);
      const flip = Math.cos(TAU * (t * p.spin + p.phase));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot + TAU * t * p.spin);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = p.color;
      const s = p.front ? p.size * 0.85 : p.size;
      if (p.kind === 0) {
        ctx.scale(1, Math.abs(flip) * 0.85 + 0.15);
        ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      } else if (p.kind === 1) {
        ctx.scale(Math.abs(flip) * 0.8 + 0.2, 1);
        ctx.beginPath();
        ctx.arc(0, 0, s / 2.4, 0, TAU);
        ctx.fill();
      } else {
        // 꼬불 리본
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-s * 0.7, 0);
        ctx.bezierCurveTo(-s * 0.3, -s * 0.6 * flip, s * 0.3, s * 0.6 * flip, s * 0.7, 0);
        ctx.stroke();
      }
      ctx.restore();
    },
  },
  stars: {
    frames: 36,
    delay: 90,
    particles: (plan) => {
      const stars = makeParticles(42, 53, (r, i) => ({
        star: true, x: 20 + r() * (WIDTH - 40), y: 16 + r() * (plan.height - 32), size: 4 + r() * 9, phase: r(), k: 1 + Math.floor(r() * 2),
        color: i % 5 === 0 ? "#ffd166" : "#ffffff", front: i % 6 === 0,
      }));
      // 별똥별 2개: 한 바퀴에 한 번씩 엇갈려 지나간다
      return [...stars, { shooting: true, start: 0.05, x0: WIDTH * 0.95, y0: 30 }, { shooting: true, start: 0.55, x0: WIDTH * 0.6, y0: 10 }];
    },
    draw(ctx, p, t) {
      if (p.shooting) {
        const d = (t - p.start + 1) % 1;
        if (d > 0.28) return;
        const k = d / 0.28;
        const x = p.x0 - k * 520;
        const y = p.y0 + k * 230;
        const g = ctx.createLinearGradient(x, y, x + 150, y - 66);
        g.addColorStop(0, "rgba(255,255,255,0.95)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.globalAlpha = Math.sin(Math.PI * k);
        ctx.strokeStyle = g;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 150, y - 66);
        ctx.stroke();
        drawSparkle(ctx, x, y, 9, "#ffffff", 1);
        ctx.restore();
        return;
      }
      const tw = 0.5 + 0.5 * Math.sin(TAU * (t * p.k + p.phase));
      drawSparkle(ctx, p.x, p.y, p.size * (0.45 + 0.55 * tw), p.color, 0.35 + 0.65 * tw);
    },
  },
};

const isAnimatedTheme = (theme) => Boolean(THEMES[theme]?.animated);

// 4×4 바이어 무늬로 살짝 흩뿌려 그라데이션 줄무늬를 없앤다(점 위치마다 늘 같은 값이라 장끼리 차이는 안 생김)
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function ditherFrame(rgba, width) {
  const out = new Uint8ClampedArray(rgba.length);
  for (let p = 0, i = 0; i < rgba.length; p += 1, i += 4) {
    const x = p % width;
    const y = (p / width) | 0;
    const d = (BAYER4[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 9;
    out[i] = rgba[i] + d;
    out[i + 1] = rgba[i + 1] + d;
    out[i + 2] = rgba[i + 2] + d;
    out[i + 3] = rgba[i + 3];
  }
  return out;
}

// GIF로 묶기: 첫 두 장(장식 위치가 다른)에서 색 255개를 뽑아 모든 장에 같은 색표를 쓰고(깜빡임 방지),
// 둘째 장부터는 앞 장과 같은 점을 투명으로 둬서 바뀐 부분만 담는다(파일 크기 줄이기). 둥근 모서리 밖도 투명.
function encodeGif(frames, width, height, delay) {
  const { GIFEncoder, quantize, applyPalette } = require("gifenc");
  const TRANSPARENT = 255;
  const half = frames[Math.floor(frames.length / 2)];
  const sample = new Uint8Array(frames[0].length + half.length);
  sample.set(frames[0], 0);
  sample.set(half, frames[0].length);
  const palette = quantize(sample, 255);
  while (palette.length < 255) palette.push([0, 0, 0]);
  const fullPalette = [...palette, [0, 0, 0]];

  const gif = GIFEncoder();
  let prev = null;
  frames.forEach((rgba, i) => {
    const index = applyPalette(ditherFrame(rgba, width), palette);
    for (let p = 0; p < index.length; p += 1) if (rgba[p * 4 + 3] < 128) index[p] = TRANSPARENT;
    const out = prev ? index.map((v, p) => (v === prev[p] ? TRANSPARENT : v)) : index;
    gif.writeFrame(out, width, height, {
      palette: i === 0 ? fullPalette : undefined,
      delay,
      transparent: true,
      transparentIndex: TRANSPARENT,
      dispose: 1,
      repeat: 0,
    });
    prev = index;
  });
  gif.finish();
  return Buffer.from(gif.bytes());
}

function renderGif(plan) {
  const effect = EFFECTS[plan.theme.animated];
  const { height } = plan;
  const base = createCanvas(WIDTH, height);
  const bctx = base.getContext("2d");
  clipCard(bctx, plan);
  drawBackdrop(bctx, plan);
  const front = createCanvas(WIDTH, height);
  const fctx = front.getContext("2d");
  clipCard(fctx, plan);
  drawForeground(fctx, plan);

  const particles = effect.particles(plan);
  const back = particles.filter((p) => !p.front);
  const fore = particles.filter((p) => p.front);
  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext("2d");
  clipCard(ctx, plan);
  const frames = [];
  for (let f = 0; f < effect.frames; f += 1) {
    const t = f / effect.frames;
    ctx.clearRect(0, 0, WIDTH, height);
    ctx.drawImage(base, 0, 0);
    for (const p of back) effect.draw(ctx, p, t, plan);
    ctx.drawImage(front, 0, 0);
    // 스티커는 살랑살랑(한 바퀴에 두 번), 옆 반짝이는 커졌다 작아졌다
    const wave = Math.sin(TAU * t * 2);
    drawBadge(ctx, plan, -0.045 + 0.04 * wave, 1 + 0.035 * Math.max(0, wave), 0.5 + 0.5 * Math.sin(TAU * t * 3));
    for (const p of fore) effect.draw(ctx, p, t, plan);
    frames.push(new Uint8Array(ctx.getImageData(0, 0, WIDTH, height).data));
  }
  return encodeGif(frames, WIDTH, height, effect.delay);
}

// type: "join" | "leave". 반환: { buffer, ext } — GIF 테마면 움직이는 GIF, 아니면 PNG
// message: 입퇴장 문구(글자만), info: [{ icon, label, value }] 정보 칩, tag: 왼쪽 위 작은 표시(「테스트」·「미리보기」),
// joinedAt: 퇴장 카드의 「함께한 지 N일」용 서버 입장 시각(ms)
async function buildWelcomeCardImage(options) {
  const plan = await planCard(options);
  if (plan.theme.animated && EFFECTS[plan.theme.animated]) {
    // 빠른 길: 미리 만들어 둔 움직이는 배경(welcomeGifPack.js, 구글 드라이브 → 봇 디스크 캐시)에 이 멤버 부분만 얹는다.
    // 배경 묶음을 못 구하면 예전처럼 처음부터 그린다(느리지만 카드는 나감)
    try {
      const { renderGifFast } = require("./welcomeGifPack");
      const buffer = await renderGifFast(plan);
      if (buffer) return { buffer, ext: "gif" };
    } catch (err) {
      console.error("[입퇴장 카드] 빠른 GIF 실패, 처음부터 그림:", err?.message ?? err);
    }
    return { buffer: renderGif(plan), ext: "gif" };
  }

  const canvas = createCanvas(WIDTH, plan.height);
  const ctx = canvas.getContext("2d");
  clipCard(ctx, plan);
  drawBackdrop(ctx, plan);
  CONFETTI.forEach(([x, y, kind, color, rot, size]) => drawConfetti(ctx, x, y, kind, CONFETTI_COLORS[color], rot, size));
  drawForeground(ctx, plan);
  drawBadge(ctx, plan);
  return { buffer: canvas.toBuffer("image/png"), ext: "png" };
}

module.exports = {
  buildWelcomeCardImage, THEMES, DEFAULT_CARD, FREE_THEME, isPremiumTheme, isAnimatedTheme, fillCardText, cleanText,
  // GIF 배경 묶음(welcomeGifPack.js)이 같은 그림을 쓰도록 내보낸다
  gifParts: { WIDTH, EFFECTS, BAYER4, roundedRect, drawPaw, drawForeground, drawBadge },
};
