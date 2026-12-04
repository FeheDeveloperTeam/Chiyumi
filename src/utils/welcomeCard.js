// 입퇴장 이미지 카드(한눈에 보이게): 왼쪽 큰 프로필 사진, 오른쪽 큰 제목·이름·「N번째 멤버!」 스티커,
// 아래 말풍선(입퇴장 문구) + 그림 아이콘이 붙은 정보 칩. 테마 4가지, 색종이·발자국 장식.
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
};

// 크림만 무료, 나머지(premium: true)는 「입퇴장카드」 유료 이용권이 있는 서버만 쓴다(premium.js hasWelcomeCardPass).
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

// type: "join" | "leave". 반환: PNG Buffer
// message: 입퇴장 문구(글자만), info: [{ icon, label, value }] 정보 칩, tag: 왼쪽 위 작은 표시(「테스트」·「미리보기」),
// joinedAt: 퇴장 카드의 「함께한 지 N일」용 서버 입장 시각(ms)
async function buildWelcomeCardImage({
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

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext("2d");
  roundedRect(ctx, 0, 0, WIDTH, height, 36);
  ctx.clip();

  // 배경 + 은은한 원 + 발자국 + 색종이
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
  CONFETTI.forEach(([x, y, kind, color, rot, size]) => drawConfetti(ctx, x, y, kind, CONFETTI_COLORS[color], rot, size));

  // 프로필 사진(크게, 흰 테두리 + 테마 테두리 + 그림자)
  const acx = 222;
  const acy = Math.round(topH / 2) + 4;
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
  const avatar = await loadAvatar(avatarUrl);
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
  if (tag) {
    const label = cleanText(tag);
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

  // 오른쪽: 큰 제목(스티커처럼 테두리) → 이름 → @아이디 → 스티커 → (작은 문구)
  const colX = 430;
  const colW = WIDTH - colX - 44;
  const yOff = acy - 199;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  fitFont(ctx, title, colW - 12, 84, "Plex Bold", 36);
  const titleText = clipToWidth(ctx, title, colW - 12);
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

  const name = ellipsize(shownName, 18);
  fitFont(ctx, name, colW, 54, "Plex Bold", 28);
  ctx.fillStyle = theme.name;
  ctx.fillText(name, colX + 6, yOff + 214);
  const handleText = cleanText(username);
  if (handleText && handleText !== shownName) {
    ctx.font = '24px "Plex Regular"';
    ctx.fillStyle = theme.sub;
    ctx.fillText(clipToWidth(ctx, `@${handleText}`, colW), colX + 8, yOff + 252);
  }

  // 스티커(살짝 기울인 알약 모양): 입장 「24번째 멤버!」, 퇴장 「함께한 지 N일」
  const [pre, big, post] = badgeParts({ join, memberCount, joinedAt });
  ctx.font = '30px "Plex Bold"';
  const preW = pre ? ctx.measureText(pre).width : 0;
  const postW = ctx.measureText(post).width;
  ctx.font = '50px "Plex Bold"';
  const bigW = big ? ctx.measureText(big).width + 4 : 0;
  const badgeW = preW + bigW + postW + 64;
  const badgeH = 76;
  const badgeX = colX;
  const badgeY = yOff + 276;
  ctx.save();
  ctx.translate(badgeX + badgeW / 2, badgeY + badgeH / 2);
  ctx.rotate(-0.045);
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.18)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  roundedRect(ctx, -badgeW / 2, -badgeH / 2, badgeW, badgeH, badgeH / 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, -badgeW / 2 + 5, -badgeH / 2 + 5, badgeW - 10, badgeH - 10, (badgeH - 10) / 2);
  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = theme.accentText;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.accentText;
  ctx.textBaseline = "middle";
  let tx = -badgeW / 2 + 32;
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
  drawSparkle(ctx, badgeX + badgeW + 18, badgeY + 6, 15, theme.accent, 0.95);
  drawSparkle(ctx, badgeX + badgeW + 40, badgeY + 40, 9, theme.accent, 0.8);

  if (sub) {
    ctx.textBaseline = "alphabetic";
    fitFont(ctx, sub, colW, 26, "Plex Regular");
    ctx.fillStyle = theme.sub;
    ctx.fillText(sub, colX + 6, yOff + 396);
  }

  // 말풍선(프로필 쪽 꼬리) — 입퇴장 문구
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
  let y = chipsTop;
  for (const row of rows) {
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

  return canvas.toBuffer("image/png");
}

module.exports = { buildWelcomeCardImage, THEMES, DEFAULT_CARD, FREE_THEME, isPremiumTheme, fillCardText, cleanText };
