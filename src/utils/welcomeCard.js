// 입퇴장 이미지 카드(한눈에 보이게): 왼쪽 큰 프로필 사진, 오른쪽 큰 제목·이름·「N번째 멤버!」 스티커,
// 아래 말풍선(입퇴장 문구) + 그림 아이콘이 붙은 정보 칩. 무료 PNG 테마 4가지(색종이·발자국 장식)와
// 유료 움직이는 GIF 템플릿 6가지(벚꽃 흩날림·눈 오는 날·축하 파티·반짝이는 별밤·고양이 별자리·냥이 풍선, animated 키).
// GIF에는 치유미 표시로 프로필 사진에 고양이 귀(가끔 까딱)가 돋고 반짝이가 사진 둘레를 돈다.
// 카드를 켜면 알림은 글·임베드 없이 이 이미지 한 장으로만 나간다.
// 카드 제목·작은 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 쓸 수 있다.
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const { boldBase64, regularBase64 } = require("../assets/fontData");

if (!GlobalFonts.has("Plex Bold")) GlobalFonts.register(Buffer.from(boldBase64, "base64"), "Plex Bold");
if (!GlobalFonts.has("Plex Regular")) GlobalFonts.register(Buffer.from(regularBase64, "base64"), "Plex Regular");

const WIDTH = 1024;
const AV_R = 140; // 프로필 사진 반지름(지름 280)

// bg: 배경 그라데이션, blob: 은은한 원, text: 제목, stroke: 제목 테두리, name: 이름, sub: 작은 글자,
// ring: 프로필 테두리·칩 테두리, deco: 발자국·반짝이, accent/accentText: 스티커, bubble/bubbleText: 말풍선, desc: GIF 템플릿 한 줄 소개
const THEMES = {
  cream: {
    label: "크림(기본)", bg: ["#fff6ea", "#f3d9b1"], blob: "#ffffff", text: "#6b4a3a", stroke: "#ffffff", name: "#4a3226", sub: "#8a6a55",
    ring: "#e1aa74", deco: "#e1aa74", accent: "#ff9f43", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#4a3226",
  },
  pink: {
    label: "벚꽃 핑크", bg: ["#ffe3e8", "#f8b9c6"], blob: "#fff4f6", text: "#8a3c50", stroke: "#ffffff", name: "#5e2333", sub: "#a35a6c",
    ring: "#ff8fab", deco: "#ff8fab", accent: "#ff5d8f", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#5e2333",
  },
  night: {
    label: "밤하늘", bg: ["#1f1b2e", "#3a2f5b"], blob: "#5a4a8a", text: "#ffffff", stroke: "#2a2342", name: "#f1ecff", sub: "#c9bdf5",
    ring: "#b9a6ff", deco: "#d9ceff", accent: "#ffd166", accentText: "#2a2342", bubble: "#4a3d78", bubbleText: "#ffffff",
  },
  mint: {
    label: "민트", bg: ["#e6fff6", "#a8e6cf"], blob: "#ffffff", text: "#2f5d50", stroke: "#ffffff", name: "#1f4238", sub: "#4f7f71",
    ring: "#4fc3a1", deco: "#4fc3a1", accent: "#16a596", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#1f4238",
  },
  // ── GIF 템플릿(움직이는 카드, 전부 유료) — animated: 아래 EFFECTS 이름
  sakura: {
    label: "벚꽃 흩날림", desc: "벚꽃잎이 카드 앞뒤로 흩날려요", premium: true, animated: "sakura", bg: ["#fff1f4", "#ffc4d3"], blob: "#ffffff", text: "#c2416a", stroke: "#ffffff", name: "#5e2333", sub: "#a35a6c",
    ring: "#ff8fab", deco: "#ff8fab", accent: "#ff5d8f", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#5e2333",
  },
  snow: {
    label: "눈 오는 날", desc: "함박눈이 내리는 눈 덮인 언덕", premium: true, animated: "snow", bg: ["#d6e8ff", "#93b6e6"], blob: "#ffffff", text: "#2f5f9e", stroke: "#ffffff", name: "#1f3a5f", sub: "#56739a",
    ring: "#7fb2f0", deco: "#7fb2f0", accent: "#4a8fe7", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#1f3a5f",
  },
  party: {
    label: "축하 파티", desc: "색종이와 반짝이는 가랜드", premium: true, animated: "party", bg: ["#fff9e6", "#ffd59a"], blob: "#ffffff", text: "#e0602f", stroke: "#ffffff", name: "#4a3226", sub: "#8a6a55",
    ring: "#ffb347", deco: "#ffb347", accent: "#7b5cff", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#4a3226",
  },
  starry: {
    label: "반짝이는 별밤", desc: "초승달 아래 별똥별이 지나가요", premium: true, animated: "stars", bg: ["#10163a", "#3b2a70"], blob: "#4b3d8f", text: "#ffffff", stroke: "#1c1747", name: "#f1ecff", sub: "#c9bdf5",
    ring: "#ffd166", deco: "#d9ceff", accent: "#ffd166", accentText: "#1c1747", bubble: "#3b3278", bubbleText: "#ffffff",
  },
  // 치유미만의 GIF 템플릿: 별이 하나씩 이어져 고양이 얼굴 별자리가 그려지는 밤하늘, 고양이 얼굴 풍선이 떠오르는 하늘
  constellation: {
    label: "고양이 별자리", desc: "별이 이어져 고양이 별자리가 그려져요", premium: true, animated: "constellation", bg: ["#0b1030", "#33266b"], blob: "#4a3c8c", text: "#ffffff", stroke: "#1a1640", name: "#f1ecff", sub: "#c9bdf5",
    ring: "#9be7ff", deco: "#c9e9ff", accent: "#ff9ecb", accentText: "#1a1640", bubble: "#2e2766", bubbleText: "#ffffff",
  },
  balloon: {
    label: "냥이 풍선", desc: "고양이 얼굴 풍선이 둥실 떠올라요", premium: true, animated: "balloon", bg: ["#dff3ff", "#ffe1f0"], blob: "#ffffff", text: "#8a5cd6", stroke: "#ffffff", name: "#4a3a66", sub: "#7d6a9a",
    ring: "#c9b6ff", deco: "#c9b6ff", accent: "#ff7eb6", accentText: "#ffffff", bubble: "#ffffff", bubbleText: "#4a3a66",
  },
};

// 기본 테마(크림·벚꽃 핑크·밤하늘·민트)는 무료, GIF 템플릿(premium: true)은 「입퇴장카드」 유료 이용권이 있는 서버만 쓴다(premium.js hasWelcomeCardPass).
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
// 한 장면 = 「배경(그라데이션) + 테마 장면(scene: 멤버와 상관없이 움직이는 것)」 → 「고정 장식(overlay: 카드 높이에 맞춰
// 아래에 붙는 언덕 등) + 발자국 + 사진·글자」 → 「치유미 표시(live: 고양이 귀·도는 반짝이·살랑이는 스티커)」.
// scene은 카드 높이 칸마다 미리 만들어 두고(welcomeGifPack.js), 나머지는 알림 때 이 멤버에 맞춰 얹는다.
// 모든 움직임은 한 바퀴(frames장)가 끝나면 처음과 똑같아지도록(끊김 없이 반복) 주기를 정수 배로 맞춘다.
const TAU = Math.PI * 2;
const wrap01 = (v) => v - Math.floor(v);
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const wrapX = (x) => ((((x + 60) % (WIDTH + 120)) + (WIDTH + 120)) % (WIDTH + 120)) - 60;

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

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// 가장자리가 부드럽게 사라지는 빛 덩어리(보케·달빛·햇살)
function glow(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

// 위에서 아래로 떨어지는 장식 위치. q(0~1): 한 바퀴 진행도, drift: 바람에 비스듬히, sway: 좌우로 살랑
function fallPos(p, t, H) {
  const q = wrap01(p.phase + t * p.speed);
  const x = p.x + q * (p.drift ?? 0) + Math.sin(TAU * (q * p.swayK + p.phase)) * p.sway;
  return { q, x: wrapX(x), y: -50 + q * (H + 100) };
}

// ── 벚꽃
function petalShape(ctx, s) {
  ctx.beginPath();
  ctx.moveTo(0, s);
  ctx.bezierCurveTo(-s * 0.95, s * 0.35, -s * 0.85, -s * 0.75, -s * 0.24, -s * 0.92);
  ctx.lineTo(0, -s * 0.6);
  ctx.lineTo(s * 0.24, -s * 0.92);
  ctx.bezierCurveTo(s * 0.85, -s * 0.75, s * 0.95, s * 0.35, 0, s);
  ctx.closePath();
}

function drawPetal(ctx, x, y, s, rot, flip, alpha, deep, light) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(flip, 1);
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, s, 0, -s);
  g.addColorStop(0, deep);
  g.addColorStop(1, light);
  ctx.fillStyle = g;
  petalShape(ctx, s);
  ctx.fill();
  ctx.strokeStyle = "rgba(214,72,118,0.22)";
  ctx.lineWidth = Math.max(1, s * 0.08);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.7);
  ctx.lineTo(0, -s * 0.3);
  ctx.stroke();
  ctx.restore();
}

function drawBlossom(ctx, x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  for (let k = 0; k < 5; k += 1) {
    ctx.save();
    ctx.rotate((k * TAU) / 5);
    ctx.translate(0, -r * 0.52);
    const g = ctx.createLinearGradient(0, r * 0.52, 0, -r * 0.52);
    g.addColorStop(0, "#ff8fb1");
    g.addColorStop(1, "#fff4f8");
    ctx.fillStyle = g;
    petalShape(ctx, r * 0.52);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#ff5d8f";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffd166";
  for (let k = 0; k < 5; k += 1) {
    const a = (k * TAU) / 5 + TAU / 10;
    ctx.beginPath();
    ctx.arc(Math.sin(a) * r * 0.32, -Math.cos(a) * r * 0.32, Math.max(1.5, r * 0.07), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// 오른쪽 위 구석의 벚나무 가지
function drawSakuraBranch(ctx) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#8a5a48";
  for (const [w, x0, y0, cx, cy, x1, y1] of [
    [12, 1060, -8, 985, 18, 905, 30],
    [7, 905, 30, 868, 34, 836, 16],
    [5, 962, 22, 978, 58, 1004, 92],
    [4, 905, 30, 900, 56, 878, 72],
  ]) {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#ff8fb1";
  for (const [x, y, rot] of [[862, 46, 0.5], [986, 66, -0.3], [932, 8, 0.9]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 5, 8, rot, 0, TAU);
    ctx.fill();
  }
  for (const [x, y, r, rot] of [[838, 16, 22, 0.3], [905, 30, 27, 1.1], [878, 74, 18, 0.6], [1004, 94, 22, 0.2], [958, 16, 21, 1.5], [1012, 40, 16, 0.9]]) {
    drawBlossom(ctx, x, y, r, rot);
  }
}

// ── 눈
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

function drawPine(ctx, x, base, s) {
  ctx.save();
  ctx.translate(x, base);
  ctx.scale(s, s);
  for (const [w, top, bot] of [[26, -66, -36], [34, -50, -18], [42, -32, 0]]) {
    ctx.fillStyle = "#86acd9";
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(w / 2, bot);
    ctx.lineTo(-w / 2, bot);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, top);
    ctx.lineTo(w * 0.2, top + (bot - top) * 0.4);
    ctx.quadraticCurveTo(0, top + (bot - top) * 0.5, -w * 0.2, top + (bot - top) * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ── 파티
function drawConfettiPiece(ctx, p, x, y, t) {
  const flip = Math.cos(TAU * (t * Math.abs(p.spin) + p.phase));
  const s = p.size;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(p.rot + TAU * t * p.spin);
  ctx.globalAlpha = p.alpha;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  if (p.kind === 0) {
    ctx.scale(1, Math.abs(flip) * 0.85 + 0.15);
    ctx.fillRect(-s / 2, -s / 4, s, s / 2);
  } else if (p.kind === 1) {
    ctx.scale(Math.abs(flip) * 0.8 + 0.2, 1);
    ctx.beginPath();
    ctx.arc(0, 0, s / 2.4, 0, TAU);
    ctx.fill();
  } else if (p.kind === 2) {
    ctx.lineWidth = Math.max(2, s * 0.28);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-s * 0.8, 0);
    ctx.bezierCurveTo(-s * 0.3, -s * 0.7 * flip, s * 0.3, s * 0.7 * flip, s * 0.8, 0);
    ctx.stroke();
  } else if (p.kind === 3) {
    ctx.scale(Math.abs(flip) * 0.8 + 0.2, 1);
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.55);
    ctx.lineTo(s * 0.5, s * 0.4);
    ctx.lineTo(-s * 0.5, s * 0.4);
    ctx.closePath();
    ctx.fill();
  } else {
    sparklePath(ctx, 0, 0, s * 0.6);
    ctx.fill();
  }
  ctx.restore();
}

// 위쪽 가랜드(삼각 깃발 + 깜빡이는 전구)
function drawGarland(ctx, t) {
  const swags = [[400, 720], [720, 1050]];
  let k = 0;
  for (const [a, b] of swags) {
    const sag = 30;
    const at = (u) => {
      const cx = (a + b) / 2;
      const cy = -4 + sag * 2;
      return [(1 - u) ** 2 * a + 2 * u * (1 - u) * cx + u * u * b, (1 - u) ** 2 * -4 + 2 * u * (1 - u) * cy + u * u * -4];
    };
    ctx.save();
    ctx.strokeStyle = "#b5835a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(a, -4);
    ctx.quadraticCurveTo((a + b) / 2, -4 + sag * 2, b, -4);
    ctx.stroke();
    ctx.restore();
    for (let i = 1; i < 8; i += 1) {
      const [x, y] = at(i / 8);
      if (i % 2) {
        ctx.save();
        ctx.fillStyle = CONFETTI_COLORS[k % CONFETTI_COLORS.length];
        ctx.shadowColor = "rgba(0,0,0,0.12)";
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.beginPath();
        ctx.moveTo(x - 14, y);
        ctx.lineTo(x + 14, y);
        ctx.lineTo(x, y + 30);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        k += 1;
      } else {
        const on = 0.5 + 0.5 * Math.sin(TAU * (2 * t + k * 0.37));
        glow(ctx, x, y + 6, 16, "#fff3b0", 0.25 + 0.6 * on);
        ctx.fillStyle = on > 0.5 ? "#fff6c9" : "#ffd98a";
        ctx.beginPath();
        ctx.arc(x, y + 6, 5, 0, TAU);
        ctx.fill();
      }
    }
  }
}

// ── 별밤
function drawTwinkle(ctx, x, y, size, color, k) {
  glow(ctx, x, y, size * 2.4, color, 0.32 * k);
  drawSparkle(ctx, x, y, size * (0.45 + 0.55 * k), color, 0.35 + 0.65 * k);
  if (k > 0.6) {
    const a = (k - 0.6) * 2;
    ctx.save();
    ctx.strokeStyle = rgba("#ffffff", 0.55 * a);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - size * 3 * k, y);
    ctx.lineTo(x + size * 3 * k, y);
    ctx.moveTo(x, y - size * 3 * k);
    ctx.lineTo(x, y + size * 3 * k);
    ctx.stroke();
    ctx.restore();
  }
}

function drawShootingStar(ctx, p, t) {
  const d = wrap01(t - p.start);
  if (d > p.len) return;
  const k = d / p.len;
  const x = p.x0 - k * 560;
  const y = p.y0 + k * 250;
  const g = ctx.createLinearGradient(x, y, x + 190, y - 85);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * k);
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + 190, y - 85);
  ctx.stroke();
  glow(ctx, x, y, 18, "#ffffff", 0.8);
  drawSparkle(ctx, x, y, 8, "#ffffff", 1);
  ctx.restore();
}

function drawMoon(ctx, x, y, r) {
  glow(ctx, x, y, r * 3.2, "#fff4c2", 0.35);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  ctx.beginPath();
  ctx.rect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
  ctx.arc(x + r * 0.48, y - r * 0.3, r * 0.86, 0, TAU);
  ctx.fillStyle = "#fff4c2";
  ctx.fill("evenodd");
  ctx.restore();
}

function starDust(count, seed) {
  return makeParticles(count, seed, (r) => {
    // 절반은 오른쪽 위로 비스듬한 은하수 띠에, 절반은 아무 데나
    const band = r() < 0.55;
    const u = r();
    return {
      x: band ? 380 + u * 680 + (r() - 0.5) * 120 : r() * WIDTH,
      yf: band ? 1 - u + (r() - 0.5) * 0.18 : r(),
      size: 0.7 + r() * 1.1,
      a: 0.25 + r() * 0.55,
    };
  });
}

function drawDust(ctx, dust, H) {
  ctx.save();
  ctx.fillStyle = "#ffffff";
  for (const d of dust) {
    ctx.globalAlpha = d.a;
    ctx.beginPath();
    ctx.arc(d.x, d.yf * H, d.size, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ── 고양이 별자리: 고양이 얼굴(귀·볼·턱) 윤곽 + 수염. 상자 안 0~1 좌표
const CAT_STARS = {
  le: [0.1, 0.02], lo: [0.02, 0.48], lc: [0.16, 0.84], ch: [0.5, 0.98], rc: [0.84, 0.84], ro: [0.98, 0.48], re: [0.9, 0.02],
  ri: [0.66, 0.26], li: [0.34, 0.26], nose: [0.5, 0.66], wl1: [-0.1, 0.56], wl2: [-0.08, 0.8], wr1: [1.1, 0.56], wr2: [1.08, 0.8],
};
const CAT_LINES = [
  ["le", "lo"], ["lo", "lc"], ["lc", "ch"], ["ch", "rc"], ["rc", "ro"], ["ro", "re"], ["re", "ri"], ["ri", "li"], ["li", "le"],
  ["nose", "wl1"], ["nose", "wl2"], ["nose", "wr1"], ["nose", "wr2"],
];
const CAT_EYES = [[0.32, 0.5], [0.68, 0.5]];

function drawCatConstellation(ctx, t) {
  const box = { x: 646, y: 40, w: 320, h: 290 };
  const at = ([u, v]) => [box.x + u * box.w, box.y + v * box.h];
  const n = CAT_LINES.length;
  const prog = clamp01((t - 0.04) / 0.46) * n; // 0.04~0.5: 선이 하나씩 그려짐
  const fade = t < 0.78 ? 1 : clamp01(1 - (t - 0.78) / 0.16); // 0.78~0.94: 사라짐
  // 선
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = rgba("#bfe6ff", 0.8 * fade);
  ctx.shadowColor = "rgba(155,231,255,0.9)";
  ctx.shadowBlur = 8;
  CAT_LINES.forEach(([a, b], i) => {
    const part = clamp01(prog - i);
    if (!part || !fade) return;
    const [x0, y0] = at(CAT_STARS[a]);
    const [x1, y1] = at(CAT_STARS[b]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + (x1 - x0) * part, y0 + (y1 - y0) * part);
    ctx.stroke();
  });
  ctx.restore();
  // 별: 선이 닿으면 「톡」 커지며 밝아지고, 사라질 때 다시 은은하게
  const reachedAt = {};
  CAT_LINES.forEach(([a, b], i) => {
    reachedAt[a] = Math.min(reachedAt[a] ?? Infinity, i);
    reachedAt[b] = Math.min(reachedAt[b] ?? Infinity, i + 1);
  });
  for (const [key, pos] of Object.entries(CAT_STARS)) {
    const [x, y] = at(pos);
    const since = prog - reachedAt[key];
    const lit = since >= 0 ? fade : 0;
    const pop = since >= 0 && since < 1 ? Math.sin(Math.PI * since) * 0.6 : 0;
    drawTwinkle(ctx, x, y, 7 * (1 + pop), "#ffffff", 0.3 + 0.7 * lit);
  }
  // 눈: 다 그려지면 노랗게 반짝, 가운데쯤 오른쪽 눈이 찡긋
  const eyesOn = t >= 0.5 ? fade : 0;
  const eyePop = t >= 0.5 && t < 0.56 ? Math.sin((Math.PI * (t - 0.5)) / 0.06) * 0.5 : 0;
  CAT_EYES.forEach((pos, i) => {
    const [x, y] = at(pos);
    const wink = i === 1 && t > 0.62 && t < 0.68 ? Math.sin((Math.PI * (t - 0.62)) / 0.06) : 0;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 1 - 0.85 * wink);
    drawTwinkle(ctx, 0, 0, 10 * (1 + eyePop), "#ffd166", 0.25 + 0.75 * eyesOn);
    ctx.restore();
  });
}

// ── 냥이 풍선
const BALLOON_COLORS = ["#ffb3c8", "#a8e6cf", "#ffe08a", "#c9b6ff", "#9fd3ff", "#ffc49b"];

function drawCloud(ctx, x, y, s, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(160,140,200,0.18)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.beginPath();
  for (const [dx, dy, r] of [[-44, 8, 24], [-14, -10, 34], [22, -4, 30], [50, 10, 22], [0, 14, 30]]) {
    ctx.moveTo(x + (dx + r) * s, y + dy * s);
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU);
  }
  ctx.fill();
  ctx.restore();
}

function earTri(ctx, s, side) {
  ctx.beginPath();
  ctx.moveTo(side * s * 0.8, -s * 0.32);
  ctx.quadraticCurveTo(side * s * 0.78, -s * 0.9, side * s * 0.62, -s * 1.14);
  ctx.quadraticCurveTo(side * s * 0.4, -s * 0.98, side * s * 0.16, -s * 0.8);
  ctx.closePath();
}

function drawCatBalloon(ctx, x, y, s, color, face, tilt, alpha, sway) {
  ctx.save();
  ctx.globalAlpha = alpha;
  // 줄
  ctx.strokeStyle = "rgba(120,100,150,0.55)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y + s * 1.1);
  ctx.bezierCurveTo(x + sway, y + s * 1.9, x - sway, y + s * 2.6, x + sway * 0.5, y + s * 3.3);
  ctx.stroke();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  // 매듭
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, s * 0.98);
  ctx.lineTo(s * 0.12, s * 1.14);
  ctx.lineTo(-s * 0.12, s * 1.14);
  ctx.closePath();
  ctx.fill();
  // 귀 + 머리(왼쪽 위가 밝은 둥근 풍선)
  const g = ctx.createRadialGradient(-s * 0.35, -s * 0.4, s * 0.1, 0, 0, s * 1.15);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, color);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  earTri(ctx, s, -1);
  ctx.fill();
  earTri(ctx, s, 1);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, s, s * 1.02, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,140,175,0.55)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * s * 0.62, -s * 0.5);
    ctx.lineTo(side * s * 0.6, -s * 0.92);
    ctx.lineTo(side * s * 0.34, -s * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  // 얼굴
  ctx.strokeStyle = "#5a4060";
  ctx.fillStyle = "#5a4060";
  ctx.lineWidth = Math.max(1.6, s * 0.07);
  ctx.lineCap = "round";
  const ey = -s * 0.05;
  for (const side of [-1, 1]) {
    const ex = side * s * 0.36;
    const closed = face === 0 || (face === 2 && side > 0);
    ctx.beginPath();
    if (closed) {
      ctx.arc(ex, ey + s * 0.06, s * 0.13, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    } else {
      ctx.arc(ex, ey, s * 0.09, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - s * 0.03, ey - s * 0.03, s * 0.03, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.beginPath();
  ctx.arc(-s * 0.08, s * 0.16, s * 0.08, 0, Math.PI);
  ctx.moveTo(s * 0.16, s * 0.16);
  ctx.arc(s * 0.08, s * 0.16, s * 0.08, 0, Math.PI);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,120,160,0.45)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * s * 0.55, s * 0.2, s * 0.14, s * 0.09, 0, 0, TAU);
    ctx.fill();
  }
  // 반짝 하이라이트
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.beginPath();
  ctx.ellipse(-s * 0.5, -s * 0.48, s * 0.15, s * 0.08, -0.7, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx, x, y, s, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s, -s * 0.3, -s * 0.45, -s, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.45, -s, s, -s * 0.3, 0, s * 0.35);
  ctx.fill();
  ctx.restore();
}

// effect별: frames(장 수)·delay(ms)·setup()(장식 만들기)·scene(ctx, 장식, t 0~1, 높이 칸 H)·overlay(ctx, plan)(아래에 붙는 고정 장식)
//  ·front(사진·글자 앞으로 지나가는 몇 개: setup·radius·at(위치)·draw — 알림 때 작은 범위만 그림)
const EFFECTS = {
  sakura: {
    frames: 64,
    delay: 50,
    setup() {
      const r = seeded(11);
      const layer = (n, seed, size, alpha, speeds, deep, light) =>
        makeParticles(n, seed, (rr) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: size[0] + rr() * (size[1] - size[0]), alpha, speed: speeds[Math.floor(rr() * speeds.length)],
          drift: -140 - rr() * 120, sway: 10 + rr() * 26, swayK: 1 + Math.floor(rr() * 2), spin: (rr() < 0.5 ? -1 : 1) * (1 + Math.floor(rr() * 2)),
          flipK: 1 + Math.floor(rr() * 2), rot: rr() * TAU, deep, light,
        }));
      return {
        bokeh: Array.from({ length: 9 }, () => ({ x: r() * WIDTH, yf: r(), rad: 26 + r() * 44, a: 0.18 + r() * 0.2 })),
        far: layer(28, 101, [6, 9], 0.6, [1], "#ffb3c8", "#ffe9ef"),
        near: [...layer(20, 202, [11, 15], 0.92, [1, 1, 2], "#ff8fb1", "#fff0f4"), ...layer(8, 303, [18, 23], 0.95, [2], "#ff7aa2", "#ffe3ec")],
      };
    },
    front: {
      setup: () =>
        makeParticles(6, 909, (rr) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: 20 + rr() * 6, speed: 1, drift: -220 - rr() * 80, sway: 20 + rr() * 30, swayK: 1,
          spin: rr() < 0.5 ? -1 : 1, flipK: 1, rot: rr() * TAU,
        })),
      radius: (p) => p.size * 1.15,
      at: (p, t, H) => fallPos(p, t, H),
      draw(ctx, p, t, H) {
        const { x, y } = fallPos(p, t, H);
        const flip = 0.25 + 0.75 * Math.abs(Math.cos(TAU * (t * p.flipK + p.phase)));
        drawPetal(ctx, x, y, p.size, p.rot + TAU * t * p.spin, flip, 0.95, "#ff7aa2", "#ffeef3");
      },
    },
    scene(ctx, s, t, H) {
      glow(ctx, 900, -30, 380, "#ffffff", 0.6);
      for (const b of s.bokeh) glow(ctx, b.x, b.yf * H, b.rad, "#ffffff", b.a);
      const petal = (p) => {
        const { x, y } = fallPos(p, t, H);
        const flip = 0.25 + 0.75 * Math.abs(Math.cos(TAU * (t * p.flipK + p.phase)));
        drawPetal(ctx, x, y, p.size, p.rot + TAU * t * p.spin, flip, p.alpha, p.deep, p.light);
      };
      s.far.forEach(petal);
      drawSakuraBranch(ctx);
      s.near.forEach(petal);
    },
  },
  snow: {
    frames: 64,
    delay: 50,
    setup() {
      const r = seeded(23);
      const dots = (n, seed, size, alpha, speeds) =>
        makeParticles(n, seed, (rr) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: size[0] + rr() * (size[1] - size[0]), alpha, speed: speeds[Math.floor(rr() * speeds.length)],
          drift: -30 - rr() * 50, sway: 6 + rr() * 16, swayK: 1 + Math.floor(rr() * 2),
        }));
      return {
        glints: Array.from({ length: 8 }, () => ({ x: r() * WIDTH, yf: r(), rad: 22 + r() * 40, a: 0.22 + r() * 0.2 })),
        far: dots(56, 505, [1.5, 2.6], 0.8, [1]),
        mid: dots(34, 606, [3.2, 5], 0.95, [1, 2]),
        near: dots(10, 707, [7, 10], 0.9, [2]),
        flakes: makeParticles(9, 404, (rr) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: 12 + rr() * 7, speed: 1, drift: -40, sway: 14 + rr() * 14, swayK: 1, rot: rr() * TAU, spin: rr() < 0.5 ? -1 : 1,
        })),
      };
    },
    front: {
      setup: () =>
        makeParticles(7, 919, (rr, i) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: i < 2 ? 16 + rr() * 5 : 8 + rr() * 3, crystal: i < 2, speed: 1, drift: -60, sway: 18 + rr() * 20, swayK: 1,
          rot: rr() * TAU, spin: rr() < 0.5 ? -1 : 1,
        })),
      radius: (p) => (p.crystal ? p.size + 10 : p.size * 2.1),
      at: (p, t, H) => fallPos(p, t, H),
      draw(ctx, p, t, H) {
        const { x, y } = fallPos(p, t, H);
        if (!p.crystal) return glow(ctx, x, y, p.size * 2, "#ffffff", 0.95);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot + TAU * t * p.spin);
        ctx.strokeStyle = "#ffffff";
        ctx.shadowColor = "rgba(80,140,220,0.9)";
        ctx.shadowBlur = 6;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        snowflakePath(ctx, p.size);
        ctx.stroke();
        ctx.restore();
      },
    },
    scene(ctx, s, t, H) {
      glow(ctx, 860, -40, 360, "#ffffff", 0.55);
      for (const g of s.glints) glow(ctx, g.x, g.yf * H, g.rad, "#ffffff", g.a);
      ctx.save();
      ctx.fillStyle = "#ffffff";
      for (const p of s.far) {
        const { x, y } = fallPos(p, t, H);
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.shadowColor = "rgba(70,120,200,0.45)";
      ctx.shadowBlur = 4;
      for (const p of s.mid) {
        const { x, y } = fallPos(p, t, H);
        ctx.globalAlpha = p.alpha;
        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      for (const p of s.flakes) {
        const { x, y } = fallPos(p, t, H);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.rot + TAU * t * p.spin);
        ctx.strokeStyle = "#ffffff";
        ctx.shadowColor = "rgba(80,140,220,0.8)";
        ctx.shadowBlur = 6;
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        snowflakePath(ctx, p.size);
        ctx.stroke();
        ctx.restore();
      }
      for (const p of s.near) {
        const { x, y } = fallPos(p, t, H);
        glow(ctx, x, y, p.size * 1.9, "#ffffff", 0.95);
      }
    },
    // 카드 아래쪽 눈 언덕과 눈 덮인 나무(카드 높이에 맞춰 붙음)
    overlay(ctx, plan) {
      const h = plan.height;
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.beginPath();
      ctx.moveTo(0, h - 62);
      ctx.bezierCurveTo(200, h - 122, 380, h - 42, 560, h - 82);
      ctx.bezierCurveTo(740, h - 122, 900, h - 72, WIDTH, h - 106);
      ctx.lineTo(WIDTH, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      for (const [x, s] of [[812, 0.75], [852, 1.05], [900, 0.85], [948, 1.2], [990, 0.9]]) drawPine(ctx, x, h - 86, s);
      ctx.save();
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(90,140,210,0.35)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = -2;
      ctx.beginPath();
      ctx.moveTo(0, h - 30);
      ctx.bezierCurveTo(260, h - 72, 520, h - 12, 760, h - 46);
      ctx.bezierCurveTo(880, h - 62, 960, h - 42, WIDTH, h - 54);
      ctx.lineTo(WIDTH, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  },
  party: {
    frames: 60,
    delay: 50,
    setup() {
      const conf = (n, seed, size, alpha, speeds) =>
        makeParticles(n, seed, (rr, i) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: size[0] + rr() * (size[1] - size[0]), alpha, speed: speeds[Math.floor(rr() * speeds.length)],
          drift: rr() * 60 - 30, sway: 10 + rr() * 20, swayK: 1 + Math.floor(rr() * 2), spin: (rr() < 0.5 ? -1 : 1) * (1 + Math.floor(rr() * 2)),
          kind: i % 5, rot: rr() * TAU, color: CONFETTI_COLORS[Math.floor(rr() * CONFETTI_COLORS.length)],
        }));
      return {
        far: conf(24, 37, [7, 10], 0.6, [1]),
        near: [...conf(30, 38, [12, 17], 0.95, [1, 2]), ...conf(10, 39, [19, 24], 0.95, [2])],
        pops: makeParticles(7, 41, (rr, i) => ({ x: 30 + rr() * (WIDTH - 60), yf: 0.12 + rr() * 0.8, at: i / 7 + rr() * 0.05, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length] })),
      };
    },
    front: {
      setup: () =>
        makeParticles(7, 929, (rr, i) => ({
          x: rr() * (WIDTH + 120) - 60, phase: rr(), size: 18 + rr() * 6, alpha: 1, speed: 1, drift: rr() * 80 - 40, sway: 16 + rr() * 20, swayK: 1,
          spin: rr() < 0.5 ? -1 : 1, kind: [0, 2, 3, 4, 1, 2, 0][i], rot: rr() * TAU, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        })),
      radius: (p) => p.size + 6,
      at: (p, t, H) => fallPos(p, t, H),
      draw(ctx, p, t, H) {
        const { x, y } = fallPos(p, t, H);
        drawConfettiPiece(ctx, p, x, y, t);
      },
    },
    scene(ctx, s, t, H) {
      ctx.save();
      ctx.translate(660, -150);
      ctx.fillStyle = rgba("#ffffff", 0.2);
      for (let k = 0; k < 9; k += 1) {
        const a = Math.PI / 2 + (k - 4) * 0.21;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 1500, a - 0.055, a + 0.055);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      glow(ctx, 660, -60, 430, "#ffffff", 0.45);
      for (const p of s.far) {
        const { x, y } = fallPos(p, t, H);
        drawConfettiPiece(ctx, p, x, y, t);
      }
      for (const p of s.pops) {
        const k = wrap01(t - p.at);
        if (k >= 0.2) continue;
        const e = Math.sin((Math.PI * k) / 0.2);
        const y = p.yf * H;
        ctx.save();
        ctx.strokeStyle = rgba(p.color, 0.7 * (1 - k / 0.2));
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, y, 8 + 34 * (k / 0.2), 0, TAU);
        ctx.stroke();
        ctx.restore();
        drawSparkle(ctx, p.x, y, 16 * e, p.color, 0.95);
      }
      drawGarland(ctx, t);
      for (const p of s.near) {
        const { x, y } = fallPos(p, t, H);
        drawConfettiPiece(ctx, p, x, y, t);
      }
    },
  },
  stars: {
    frames: 64,
    delay: 50,
    setup() {
      return {
        dust: starDust(240, 61),
        twinkles: makeParticles(34, 53, (r, i) => ({
          x: 20 + r() * (WIDTH - 40), yf: 0.04 + r() * 0.92, size: 4 + r() * 7, phase: r(), k: 1 + Math.floor(r() * 3),
          color: i % 5 === 0 ? "#ffd166" : i % 7 === 0 ? "#bfe6ff" : "#ffffff",
        })),
        shooting: [{ start: 0.08, len: 0.2, x0: 1020, y0: 20 }, { start: 0.42, len: 0.2, x0: 780, y0: -10 }, { start: 0.74, len: 0.2, x0: 1080, y0: 130 }],
      };
    },
    scene(ctx, s, t, H) {
      glow(ctx, 780, 140, 320, "#7b5cff", 0.3);
      glow(ctx, 300, H * 0.8, 320, "#ff6fae", 0.14);
      glow(ctx, 980, H, 300, "#4cc9f0", 0.16);
      drawDust(ctx, s.dust, H);
      drawMoon(ctx, 962, 62, 28);
      for (const p of s.twinkles) drawTwinkle(ctx, p.x, p.yf * H, p.size, p.color, 0.5 + 0.5 * Math.sin(TAU * (t * p.k + p.phase)));
      for (const p of s.shooting) drawShootingStar(ctx, p, t);
    },
  },
  constellation: {
    frames: 64,
    delay: 50,
    setup() {
      return {
        dust: starDust(200, 71),
        twinkles: makeParticles(22, 73, (r) => ({ x: 20 + r() * 600, yf: 0.04 + r() * 0.92, size: 3 + r() * 5, phase: r(), k: 1 + Math.floor(r() * 3) })),
        shooting: [{ start: 0.84, len: 0.16, x0: 640, y0: -20 }],
      };
    },
    scene(ctx, s, t, H) {
      glow(ctx, 800, 190, 320, "#7b5cff", 0.28);
      glow(ctx, 180, H * 0.75, 300, "#ff6fae", 0.12);
      drawDust(ctx, s.dust, H);
      for (const p of s.twinkles) drawTwinkle(ctx, p.x, p.yf * H, p.size, "#ffffff", 0.5 + 0.5 * Math.sin(TAU * (t * p.k + p.phase)));
      for (const p of s.shooting) drawShootingStar(ctx, p, t);
      drawCatConstellation(ctx, t);
    },
    // 아래쪽 지평선에 분홍빛 노을
    overlay(ctx, plan) {
      glow(ctx, WIDTH / 2, plan.height + 160, 620, "#ff8fc7", 0.4);
    },
  },
  balloon: {
    frames: 64,
    delay: 50,
    setup() {
      return {
        clouds: [[110, 0.16, 1.0, 0.9], [560, 0.06, 0.75, 0.85], [980, 0.32, 1.15, 0.9], [330, 0.6, 0.85, 0.75], [790, 0.74, 1.05, 0.8], [60, 0.9, 0.9, 0.7]],
        balloons: makeParticles(9, 77, (r, i) => {
          const depth = i % 3; // 0 가까이, 1 중간, 2 멀리
          return {
            x: 50 + ((i * 0.618034) % 1) * (WIDTH - 100), phase: i / 9 + r() * 0.04,
            size: depth === 0 ? 36 + r() * 6 : depth === 1 ? 26 + r() * 4 : 17 + r() * 4,
            alpha: depth === 2 ? 0.7 : 1, color: BALLOON_COLORS[i % BALLOON_COLORS.length], face: i % 3, sway: 8 + r() * 14,
          };
        }).sort((a, b) => a.size - b.size),
        hearts: makeParticles(10, 79, (r, i) => ({ x: r() * WIDTH, phase: r(), size: 6 + r() * 5, sway: 6 + r() * 10, color: i % 2 ? "#ff9ecb" : "#ffffff" })),
      };
    },
    front: {
      setup: () => makeParticles(5, 939, (rr, i) => ({ x: 60 + rr() * (WIDTH - 120), phase: rr(), size: 11 + rr() * 5, sway: 10 + rr() * 12, color: i % 2 ? "#ff7eb6" : "#ffb3d1" })),
      radius: (p) => p.size + p.sway + 4,
      at: (p, t, H) => {
        const q = wrap01(p.phase + t);
        return { x: p.x, y: H + 20 - q * (H + 60) };
      },
      draw(ctx, p, t, H) {
        const q = wrap01(p.phase + t);
        drawHeart(ctx, p.x + Math.sin(TAU * (q + p.phase)) * p.sway, H + 20 - q * (H + 60), p.size, p.color, 0.9);
      },
    },
    scene(ctx, s, t, H) {
      glow(ctx, 880, -20, 340, "#fffbe8", 0.85);
      for (const [x, yf, sc, a] of s.clouds) drawCloud(ctx, x, yf * H, sc, a);
      for (const p of s.hearts) {
        const q = wrap01(p.phase + t);
        drawHeart(ctx, p.x + Math.sin(TAU * (q + p.phase)) * p.sway, H + 20 - q * (H + 60), p.size, p.color, 0.75);
      }
      for (const p of s.balloons) {
        const q = wrap01(p.phase + t);
        const y = H + p.size * 1.4 - q * (H + p.size * 5.2);
        const x = p.x + Math.sin(TAU * (q + p.phase)) * p.sway;
        drawCatBalloon(ctx, x, y, p.size, p.color, p.face, Math.sin(TAU * (q + p.phase + 0.25)) * 0.12, p.alpha, Math.sin(TAU * (q + p.phase)) * p.size * 0.5);
      }
    },
  },
};

const isAnimatedTheme = (theme) => Boolean(THEMES[theme]?.animated);

// GIF 배경: 카드 높이와 상관없이 같은 모양(그라데이션은 높이 640 기준, 은은한 원은 위쪽 기준)
function drawGifBase(ctx, theme, H) {
  const bg = ctx.createLinearGradient(0, 0, WIDTH, 640);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, H);
  for (const [x, y, r, a] of [[230, 200, 250, 0.35], [WIDTH - 60, 520, 220, 0.3], [WIDTH * 0.7, 10, 130, 0.22]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = theme.blob;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

// 움직이는 배경 한 장(멤버와 상관없음): 배경 + 테마 장면
function drawGifScene(ctx, theme, state, t, H) {
  drawGifBase(ctx, theme, H);
  EFFECTS[theme.animated].scene(ctx, state, t, H);
}

// 멤버 부분 바로 뒤에 깔리는 고정 장식(카드 높이에 맞춤) + 발자국
function drawGifStatic(ctx, plan) {
  EFFECTS[plan.theme.animated]?.overlay?.(ctx, plan);
  drawPaw(ctx, WIDTH - 90, plan.topH - 60, 1.2, plan.theme.deco, 0.18);
  drawPaw(ctx, WIDTH - 170, plan.topH - 20, 0.75, plan.theme.deco, 0.14);
}

// ── 치유미 표시(GIF 템플릿 공통): 프로필 사진 위로 고양이 귀가 돋고 가끔 한쪽씩 까딱, 반짝이 두 개가 사진 둘레를 돈다
function earPath(ctx, w, h) {
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0);
  ctx.quadraticCurveTo(-w * 0.32, -h * 0.62, -w * 0.07, -h * 0.96);
  ctx.quadraticCurveTo(0, -h * 1.04, w * 0.07, -h * 0.96);
  ctx.quadraticCurveTo(w * 0.32, -h * 0.62, w / 2, 0);
  ctx.closePath();
}

// 귀 까딱(0~1): 오른쪽 귀는 0.26, 왼쪽 귀는 0.64에 0.1 동안 두 번
function earFlick(t, side) {
  const d = wrap01(t - (side > 0 ? 0.26 : 0.64));
  return d < 0.1 ? Math.abs(Math.sin((TAU * d) / 0.1)) : 0;
}

function drawCatEars(ctx, plan, t) {
  const { acx, acy, theme } = plan;
  for (const side of [-1, 1]) {
    const flick = earFlick(t, side);
    const ang = side * 0.6;
    const dist = AV_R - 6;
    ctx.save();
    ctx.translate(acx + Math.sin(ang) * dist, acy - Math.cos(ang) * dist);
    ctx.rotate(ang + side * 0.3 * flick);
    ctx.scale(1, 1 - 0.1 * flick);
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.16)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = "#ffffff";
    earPath(ctx, 118, 88);
    ctx.fill();
    ctx.restore();
    ctx.translate(0, -3);
    ctx.fillStyle = theme.ring;
    earPath(ctx, 94, 76);
    ctx.fill();
    ctx.translate(0, -6);
    ctx.fillStyle = "#ffc2d4";
    earPath(ctx, 54, 52);
    ctx.fill();
    ctx.restore();
  }
}

const ORBIT_R = AV_R + 34;
const orbitAngle = (t, k) => TAU * t + k * Math.PI - Math.PI / 2;

function drawOrbit(ctx, plan, t) {
  const { acx, acy, theme } = plan;
  for (let k = 0; k < 2; k += 1) {
    const a = orbitAngle(t, k);
    for (let j = 3; j >= 1; j -= 1) {
      const aj = a - j * 0.1;
      ctx.save();
      ctx.globalAlpha = 0.6 - j * 0.14;
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(acx + Math.cos(aj) * ORBIT_R, acy + Math.sin(aj) * ORBIT_R, 4.5 - j, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    const x = acx + Math.cos(a) * ORBIT_R;
    const y = acy + Math.sin(a) * ORBIT_R;
    glow(ctx, x, y, 28, theme.accent, 0.85);
    drawSparkle(ctx, x, y, 15, "#ffffff", 1);
    drawSparkle(ctx, x, y, 6, theme.accent, 0.9);
  }
}

// 스티커 「통통」: 한 바퀴에 두 번(0~0.16, 0.5~0.66) 커졌다 흔들리고, 나머지는 가만히
function badgeBounce(t) {
  for (const at of [0, 0.5]) {
    const d = wrap01(t - at);
    if (d < 0.16) {
      const k = d / 0.16;
      return { k, angle: -0.045 + 0.09 * Math.sin(3 * Math.PI * k) * (1 - k), scale: 1 + 0.09 * Math.sin(Math.PI * k), twinkle: Math.sin(Math.PI * k) };
    }
  }
  return null;
}

function drawBouncyBadge(ctx, plan, t) {
  const b = badgeBounce(t);
  if (b) drawBadge(ctx, plan, b.angle, b.scale, 0.3 + 0.7 * b.twinkle);
  else drawBadge(ctx, plan, -0.045, 1, 0.3);
}

// 제목 글자 위로 빛이 비스듬히 쓱 지나간다(한 바퀴에 한 번, 0.3~0.46). 흰 글자 테마는 강조색 빛
const SHINE_AT = 0.3;
const SHINE_LEN = 0.16;
function shineProgress(t) {
  const d = wrap01(t - SHINE_AT);
  return d < SHINE_LEN ? d / SHINE_LEN : null;
}

function titleBox(plan) {
  const m = createCanvas(1, 1).getContext("2d");
  const size = fitFont(m, plan.title, plan.colW - 12, 84, "Plex Bold", 36);
  const text = clipToWidth(m, plan.title, plan.colW - 12);
  return { text, size, x: plan.colX + 6, base: plan.yOff + 142, w: Math.ceil(m.measureText(text).width) };
}

function drawTitleShine(ctx, plan, k) {
  const box = titleBox(plan);
  const pad = 12;
  const w = box.w + pad * 2;
  const h = Math.round(box.size * 1.35) + pad * 2;
  const top = box.base - box.size - pad;
  const c = createCanvas(w, h);
  const cx = c.getContext("2d");
  cx.font = `${box.size}px "Plex Bold"`;
  cx.textBaseline = "alphabetic";
  cx.fillStyle = "#000";
  cx.fillText(box.text, pad, box.base - top);
  cx.globalCompositeOperation = "source-in";
  const light = /^#f/i.test(plan.theme.text) ? plan.theme.accent : "#ffffff";
  const center = -80 + k * (w + 160);
  const g = cx.createLinearGradient(center - 70, 0, center + 70, h * 0.6);
  g.addColorStop(0, rgba(light, 0));
  g.addColorStop(0.5, rgba(light, 0.85));
  g.addColorStop(1, rgba(light, 0));
  cx.fillStyle = g;
  cx.fillRect(0, 0, w, h);
  ctx.drawImage(c, box.x - pad, top);
}

// 치유미 표시 조각: layer("under" 멤버 부분 뒤 / "over" 앞), state(t)(앞 장과 같으면 다시 그리지 않음),
// rects(t)(그리는 범위, 디자인 좌표 [x, y, w, h] — 넉넉하게), draw(ctx, t)
function liveParts(plan) {
  const { acx, acy, badge } = plan;
  const front = EFFECTS[plan.theme.animated]?.front;
  const flyers = front ? front.setup() : [];
  return [
    ...(front
      ? [
          {
            layer: "over",
            state: (t) => t,
            rects: (t) =>
              flyers.map((p) => {
                const { x, y } = front.at(p, t, plan.height);
                const r = front.radius(p) + 6;
                return [x - r, y - r, r * 2, r * 2];
              }),
            draw: (ctx, t) => {
              for (const p of flyers) front.draw(ctx, p, t, plan.height);
            },
          },
        ]
      : []),
    {
      layer: "under",
      state: (t) => `${earFlick(t, -1).toFixed(4)}|${earFlick(t, 1).toFixed(4)}`,
      rects: () => [[acx - 236, acy - 250, 472, 200]],
      draw: (ctx, t) => drawCatEars(ctx, plan, t),
    },
    {
      layer: "over",
      state: (t) => t,
      rects: (t) =>
        [0, 1].map((k) => {
          const a = orbitAngle(t, k);
          const xs = [Math.cos(a), Math.cos(a - 0.3)].map((c) => acx + c * ORBIT_R);
          const ys = [Math.sin(a), Math.sin(a - 0.3)].map((s) => acy + s * ORBIT_R);
          const x = Math.min(...xs) - 32;
          const y = Math.min(...ys) - 32;
          return [x, y, Math.max(...xs) + 32 - x, Math.max(...ys) + 32 - y];
        }),
      draw: (ctx, t) => drawOrbit(ctx, plan, t),
    },
    {
      layer: "over",
      state: (t) => shineProgress(t) ?? "rest",
      rects: () => {
        const box = titleBox(plan);
        return [[box.x - 20, box.base - box.size - 20, box.w + 40, box.size * 1.35 + 40]];
      },
      draw: (ctx, t) => {
        const k = shineProgress(t);
        if (k !== null) drawTitleShine(ctx, plan, k);
      },
    },
    {
      layer: "over",
      state: (t) => badgeBounce(t)?.k ?? "rest",
      rects: () => [[badge.x - 44, badge.y - 48, badge.w + 120, badge.h + 96]],
      draw: (ctx, t) => drawBouncyBadge(ctx, plan, t),
    },
  ];
}

// 한 층(under/over)의 치유미 표시를 모두 그린다(느린 길·미리보기용)
function drawLive(ctx, plan, t, layer) {
  for (const part of liveParts(plan)) if (part.layer === layer) part.draw(ctx, t);
}

// 4×4 바이어 무늬로 살짝 흩뿌려 그라데이션 줄무늬를 없앤다(점 위치마다 늘 같은 값이라 장끼리 차이는 안 생김)
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
function ditherFrame(rgba, width) {
  const out = new Uint8ClampedArray(rgba.length);
  for (let p = 0, i = 0; i < rgba.length; p += 1, i += 4) {
    const d = (BAYER4[(((p / width) | 0) & 3) * 4 + ((p % width) & 3)] / 16 - 0.47) * 9;
    out[i] = rgba[i] + d;
    out[i + 1] = rgba[i + 1] + d;
    out[i + 2] = rgba[i + 2] + d;
    out[i + 3] = rgba[i + 3];
  }
  return out;
}

// 느린 길(배경 묶음을 못 쓸 때만): 장마다 처음부터 그려 GIF로. 메모리를 아끼려고 768px로 그리고 한 장씩 바로 담는다.
// 색표는 첫 장과 가운데 장에서 뽑아 모든 장이 같이 쓴다(깜빡임 방지), 둘째 장부터는 바뀐 점만 담는다.
function renderGif(plan) {
  const { GIFEncoder, quantize, applyPalette } = require("gifenc");
  const S = 0.75;
  const effect = EFFECTS[plan.theme.animated];
  const state = effect.setup();
  const W = Math.round(WIDTH * S);
  const H = Math.round(plan.height * S);
  const front = createCanvas(W, H);
  const fctx = front.getContext("2d");
  fctx.setTransform(S, 0, 0, S, 0, 0);
  clipCard(fctx, plan);
  drawGifStatic(fctx, plan);
  drawForeground(fctx, plan);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const frameAt = (f) => {
    const t = f / effect.frames;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.setTransform(S, 0, 0, S, 0, 0);
    clipCard(ctx, plan);
    drawGifScene(ctx, plan.theme, state, t, plan.height);
    drawLive(ctx, plan, t, "under");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(front, 0, 0);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    drawLive(ctx, plan, t, "over");
    ctx.restore();
    return ctx.getImageData(0, 0, W, H).data;
  };
  const TRANSPARENT = 255;
  const a = frameAt(0);
  const sample = new Uint8Array(a.length * 2);
  sample.set(a, 0);
  sample.set(frameAt(Math.floor(effect.frames / 2)), a.length);
  const palette = quantize(sample, 255);
  while (palette.length < 255) palette.push([0, 0, 0]);
  const gif = GIFEncoder();
  let prev = null;
  for (let f = 0; f < effect.frames; f += 1) {
    const rgbaData = frameAt(f);
    const index = applyPalette(ditherFrame(rgbaData, W), palette);
    for (let p = 0; p < index.length; p += 1) if (rgbaData[p * 4 + 3] < 128) index[p] = TRANSPARENT;
    const out = prev ? index.map((v, p) => (v === prev[p] ? TRANSPARENT : v)) : index;
    gif.writeFrame(out, W, H, {
      palette: f === 0 ? [...palette, [0, 0, 0]] : undefined,
      delay: effect.delay,
      transparent: true,
      transparentIndex: TRANSPARENT,
      dispose: 1,
      repeat: 0,
    });
    prev = index;
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// type: "join" | "leave". 반환: { buffer, ext } — GIF 테마면 움직이는 GIF, 아니면 PNG
// message: 입퇴장 문구(글자만), info: [{ icon, label, value }] 정보 칩, tag: 왼쪽 위 작은 표시(「테스트」·「미리보기」),
// joinedAt: 퇴장 카드의 「함께한 지 N일」용 서버 입장 시각(ms)
async function buildWelcomeCardImage(options) {
  const plan = await planCard(options);
  if (plan.theme.animated && EFFECTS[plan.theme.animated]) {
    // 빠른 길: 미리 만들어 둔 움직이는 배경(welcomeGifPack.js, 구글 드라이브 → 봇 디스크 캐시)에 이 멤버 부분만 얹는다.
    // 배경 묶음을 못 구하면 처음부터 그린다(느리지만 카드는 나감)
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
  gifParts: { WIDTH, EFFECTS, BAYER4, roundedRect, drawForeground, drawGifScene, drawGifStatic, drawLive, liveParts, planCard },
};
