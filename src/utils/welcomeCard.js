// 입퇴장 이미지 카드: 프로필 사진(동그랗게) + 큰 제목 + 이름 + 한 줄 문구. 테마 4가지.
// 카드 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 쓸 수 있다.
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const { boldBase64, regularBase64 } = require("../assets/fontData");

if (!GlobalFonts.has("Plex Bold")) GlobalFonts.register(Buffer.from(boldBase64, "base64"), "Plex Bold");
if (!GlobalFonts.has("Plex Regular")) GlobalFonts.register(Buffer.from(regularBase64, "base64"), "Plex Regular");

const WIDTH = 1024;
const HEIGHT = 450;
const AVATAR = 196;

// bg: 배경 그라데이션, blob: 은은한 원, text: 제목, name: 이름, sub: 문구, ring: 프로필 테두리, deco: 발자국·반짝이
const THEMES = {
  cream: { label: "크림(기본)", bg: ["#fff6ea", "#f3d9b1"], blob: "#ffffff", text: "#6b4a3a", name: "#4a3226", sub: "#8a6a55", ring: "#e1aa74", deco: "#e1aa74" },
  pink: { label: "벚꽃 핑크", bg: ["#ffe3e8", "#f8b9c6"], blob: "#fff4f6", text: "#8a3c50", name: "#5e2333", sub: "#a35a6c", ring: "#ff8fab", deco: "#ff8fab" },
  night: { label: "밤하늘", bg: ["#1f1b2e", "#3a2f5b"], blob: "#5a4a8a", text: "#ffffff", name: "#f1ecff", sub: "#c9bdf5", ring: "#b9a6ff", deco: "#d9ceff" },
  mint: { label: "민트", bg: ["#e6fff6", "#a8e6cf"], blob: "#ffffff", text: "#2f5d50", name: "#1f4238", sub: "#4f7f71", ring: "#4fc3a1", deco: "#4fc3a1" },
};

const DEFAULT_CARD = {
  theme: "cream",
  joinTitle: "환영해요!",
  joinSub: "{서버}의 {인원}번째 멤버예요",
  leaveTitle: "안녕히 가세요",
  leaveSub: "{서버}에서 함께해 줘서 고마워요",
};

function fillCardText(template, { name, guildName, memberCount }) {
  return String(template ?? "")
    .replaceAll("{이름}", name)
    .replaceAll("{유저}", name)
    .replaceAll("{서버}", guildName)
    .replaceAll("{인원}", String(memberCount));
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

function drawSparkle(ctx, x, y, size, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.18, -size * 0.18, size, 0);
  ctx.quadraticCurveTo(size * 0.18, size * 0.18, 0, size);
  ctx.quadraticCurveTo(-size * 0.18, size * 0.18, -size, 0);
  ctx.quadraticCurveTo(-size * 0.18, -size * 0.18, 0, -size);
  ctx.fill();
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
function fitFont(ctx, text, maxWidth, size, family) {
  let s = size;
  do {
    ctx.font = `${s}px "${family}"`;
    if (ctx.measureText(text).width <= maxWidth) break;
    s -= 2;
  } while (s > 16);
  return s;
}

function ellipsize(text, max) {
  const chars = [...String(text)];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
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

// type: "join" | "leave". 반환: PNG Buffer
async function buildWelcomeCardImage({ type, avatarUrl, displayName, username, guildName, memberCount, card }) {
  const settings = { ...DEFAULT_CARD, ...(card ?? {}) };
  const theme = THEMES[settings.theme] ?? THEMES.cream;
  const join = type !== "leave";
  const vars = { name: displayName, guildName, memberCount };
  const title = ellipsize(fillCardText(join ? settings.joinTitle : settings.leaveTitle, vars), 24);
  const sub = ellipsize(fillCardText(join ? settings.joinSub : settings.leaveSub, vars), 48);

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  roundedRect(ctx, 0, 0, WIDTH, HEIGHT, 32);
  ctx.clip();

  // 배경
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [x, y, r, a] of [[90, 60, 190, 0.35], [WIDTH - 70, HEIGHT - 30, 230, 0.3], [WIDTH * 0.72, 40, 120, 0.22]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = theme.blob;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // 장식(발자국·반짝이)
  drawPaw(ctx, 96, HEIGHT - 70, 1.3, theme.deco, 0.16);
  drawPaw(ctx, 170, HEIGHT - 120, 0.8, theme.deco, 0.12);
  drawPaw(ctx, WIDTH - 110, 90, 1.2, theme.deco, 0.16);
  drawPaw(ctx, WIDTH - 190, 150, 0.75, theme.deco, 0.12);
  for (const [x, y, s, a] of [[260, 70, 14, 0.5], [WIDTH - 280, 330, 12, 0.45], [WIDTH - 230, 60, 9, 0.4], [210, 360, 10, 0.4], [WIDTH / 2 + 170, 95, 8, 0.45]]) {
    drawSparkle(ctx, x, y, s, theme.deco, a);
  }

  // 프로필 사진(동그랗게, 테두리·은은한 빛)
  const cx = WIDTH / 2;
  const cy = 132;
  const glow = ctx.createRadialGradient(cx, cy, AVATAR * 0.4, cx, cy, AVATAR);
  glow.addColorStop(0, `${theme.ring}55`);
  glow.addColorStop(1, `${theme.ring}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(cx - AVATAR, cy - AVATAR, AVATAR * 2, AVATAR * 2);
  ctx.beginPath();
  ctx.arc(cx, cy, AVATAR / 2 + 8, 0, Math.PI * 2);
  ctx.fillStyle = theme.ring;
  ctx.fill();
  const avatar = await loadAvatar(avatarUrl);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, AVATAR / 2, 0, Math.PI * 2);
  ctx.clip();
  if (avatar) ctx.drawImage(avatar, cx - AVATAR / 2, cy - AVATAR / 2, AVATAR, AVATAR);
  else {
    ctx.fillStyle = theme.bg[1];
    ctx.fillRect(cx - AVATAR / 2, cy - AVATAR / 2, AVATAR, AVATAR);
  }
  ctx.restore();
  // 입장/퇴장 표시(프로필 오른쪽 아래 작은 배지)
  const bx = cx + AVATAR / 2 - 22;
  const by = cy + AVATAR / 2 - 22;
  ctx.beginPath();
  ctx.arc(bx, by, 24, 0, Math.PI * 2);
  ctx.fillStyle = join ? "#57c785" : "#ed6a6a";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = theme.bg[0];
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = '30px "Plex Bold"';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(join ? "+" : "−", bx, by + 1);

  // 제목·이름·문구
  ctx.textBaseline = "alphabetic";
  fitFont(ctx, title, WIDTH - 140, 58, "Plex Bold");
  ctx.fillStyle = theme.text;
  ctx.fillText(title, cx, 310);
  // 이름 + @아이디를 한 덩어리로 가운데 정렬(아이디가 이름과 같거나 자리가 모자라면 이름만)
  const name = ellipsize(displayName, 22);
  const nameSize = fitFont(ctx, name, WIDTH - 200, 40, "Plex Bold");
  const nameWidth = ctx.measureText(name).width;
  let handle = username && username !== displayName ? `@${ellipsize(username, 28)}` : "";
  ctx.font = '22px "Plex Regular"';
  const handleWidth = handle ? ctx.measureText(handle).width : 0;
  if (handle && nameWidth + 14 + handleWidth > WIDTH - 120) handle = "";
  const groupWidth = nameWidth + (handle ? 14 + handleWidth : 0);
  const left = cx - groupWidth / 2;
  ctx.textAlign = "left";
  ctx.font = `${nameSize}px "Plex Bold"`;
  ctx.fillStyle = theme.name;
  ctx.fillText(name, left, 362);
  if (handle) {
    ctx.font = '22px "Plex Regular"';
    ctx.fillStyle = theme.sub;
    ctx.fillText(handle, left + nameWidth + 14, 362);
  }
  ctx.textAlign = "center";
  fitFont(ctx, sub, WIDTH - 160, 26, "Plex Regular");
  ctx.fillStyle = theme.sub;
  ctx.fillText(sub, cx, 408);

  return canvas.toBuffer("image/png");
}

module.exports = { buildWelcomeCardImage, THEMES, DEFAULT_CARD, fillCardText };
