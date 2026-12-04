// 입퇴장 이미지 카드: 프로필 사진(동그랗게) + 큰 제목 + 이름 + 한 줄 문구 + 아래 판(입퇴장 문구·정보 칩). 테마 4가지.
// 카드를 켜면 알림은 글·임베드 없이 이 이미지 한 장으로만 나간다.
// 카드 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 쓸 수 있다.
const { createCanvas, loadImage, GlobalFonts } = require("@napi-rs/canvas");
const { boldBase64, regularBase64 } = require("../assets/fontData");

if (!GlobalFonts.has("Plex Bold")) GlobalFonts.register(Buffer.from(boldBase64, "base64"), "Plex Bold");
if (!GlobalFonts.has("Plex Regular")) GlobalFonts.register(Buffer.from(regularBase64, "base64"), "Plex Regular");

const WIDTH = 1024;
const HEIGHT = 450; // 아래 판이 없을 때 높이(있으면 그만큼 길어짐)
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
  if (rest.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last && ctx.measureText(`${last}…`).width > maxWidth) last = [...last].slice(0, -1).join("");
    lines[lines.length - 1] = `${last}…`;
  }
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

const MESSAGE_FONT = 26;
const MESSAGE_LINE = 38;
const CHIP_H = 50;
const CHIP_GAP = 12;
const CHIP_PAD = 20;
const PANEL_X = 56;
const PANEL_PAD = 24;
const PANEL_TOP = 446;

// 아래 판(입퇴장 문구 + 정보 칩)이 차지할 자리를 먼저 잰다(카드 높이를 정하려고)
function measurePanel(ctx, message, info) {
  const maxWidth = WIDTH - PANEL_X * 2 - PANEL_PAD * 2;
  ctx.font = `${MESSAGE_FONT}px "Plex Bold"`;
  const lines = message ? wrapText(ctx, message, maxWidth, 3) : [];
  const chips = info.map(({ label, value }) => {
    ctx.font = '20px "Plex Regular"';
    const lw = ctx.measureText(label).width;
    ctx.font = '22px "Plex Bold"';
    let v = value;
    while ([...v].length > 2 && lw + 10 + ctx.measureText(v).width + CHIP_PAD * 2 > maxWidth) v = `${[...v].slice(0, -2).join("")}…`;
    return { label, value: v, lw, w: lw + 10 + ctx.measureText(v).width + CHIP_PAD * 2 };
  });
  const rows = [];
  for (const chip of chips) {
    const row = rows[rows.length - 1];
    if (row && row.w + CHIP_GAP + chip.w <= maxWidth) {
      row.items.push(chip);
      row.w += CHIP_GAP + chip.w;
    } else rows.push({ items: [chip], w: chip.w });
  }
  if (!lines.length && !rows.length) return null;
  const gap = lines.length && rows.length ? 20 : 0;
  const chipsH = rows.length ? rows.length * CHIP_H + (rows.length - 1) * CHIP_GAP : 0;
  return { lines, rows, gap, height: PANEL_PAD * 2 + lines.length * MESSAGE_LINE + gap + chipsH };
}

// type: "join" | "leave". 반환: PNG Buffer
// message: 입퇴장 문구(글자만), info: [{ label, value }] 정보 칩, tag: 왼쪽 위 작은 표시(「테스트」·「미리보기」)
async function buildWelcomeCardImage({ type, avatarUrl, displayName, username, guildName, memberCount, card, message = "", info = [], tag = null }) {
  const settings = { ...DEFAULT_CARD, ...(card ?? {}) };
  const theme = THEMES[settings.theme] ?? THEMES.cream;
  const join = type !== "leave";
  const shownName = cleanText(displayName) || cleanText(username) || "멤버";
  const vars = { name: shownName, guildName: cleanText(guildName), memberCount };
  const title = ellipsize(cleanText(fillCardText(join ? settings.joinTitle : settings.leaveTitle, vars)), 24);
  const sub = ellipsize(cleanText(fillCardText(join ? settings.joinSub : settings.leaveSub, vars)), 48);
  const cleanInfo = (info ?? [])
    .map(({ label, value }) => ({ label: cleanText(label), value: cleanText(value) || "-" }))
    .filter((item) => item.label);

  const panel = measurePanel(createCanvas(1, 1).getContext("2d"), cleanText(message), cleanInfo);
  const height = panel ? PANEL_TOP + panel.height + 36 : HEIGHT;

  const canvas = createCanvas(WIDTH, height);
  const ctx = canvas.getContext("2d");
  roundedRect(ctx, 0, 0, WIDTH, height, 32);
  ctx.clip();

  // 배경
  const bg = ctx.createLinearGradient(0, 0, WIDTH, height);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, height);
  for (const [x, y, r, a] of [[90, 60, 190, 0.35], [WIDTH - 70, height - 30, 230, 0.3], [WIDTH * 0.72, 40, 120, 0.22]]) {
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

  // 왼쪽 위 작은 표시(테스트·미리보기)
  if (tag) {
    const label = cleanText(tag);
    ctx.font = '20px "Plex Bold"';
    const w = ctx.measureText(label).width + 32;
    roundedRect(ctx, 28, 26, w, 38, 19);
    ctx.fillStyle = theme.ring;
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 28 + w / 2, 26 + 20);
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
  const name = ellipsize(shownName, 22);
  const nameSize = fitFont(ctx, name, WIDTH - 200, 40, "Plex Bold");
  const nameWidth = ctx.measureText(name).width;
  const handleText = cleanText(username);
  let handle = handleText && handleText !== shownName ? `@${ellipsize(handleText, 28)}` : "";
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

  // 아래 판: 입퇴장 문구 + 정보 칩(계정 생성일·서버 입장일·초대자·퇴장 일시·현재 인원)
  if (panel) {
    ctx.save();
    roundedRect(ctx, PANEL_X, PANEL_TOP, WIDTH - PANEL_X * 2, panel.height, 26);
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = theme.blob;
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.ring;
    ctx.stroke();
    ctx.restore();

    let y = PANEL_TOP + PANEL_PAD;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = `${MESSAGE_FONT}px "Plex Bold"`;
    ctx.fillStyle = theme.name;
    for (const line of panel.lines) {
      ctx.fillText(line, cx, y + MESSAGE_LINE / 2);
      y += MESSAGE_LINE;
    }
    y += panel.gap;
    for (const row of panel.rows) {
      let x = cx - row.w / 2;
      for (const chip of row.items) {
        ctx.save();
        roundedRect(ctx, x, y, chip.w, CHIP_H, CHIP_H / 2);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = theme.bg[0];
        ctx.fill();
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.ring;
        ctx.stroke();
        ctx.restore();
        ctx.textAlign = "left";
        ctx.font = '20px "Plex Regular"';
        ctx.fillStyle = theme.sub;
        ctx.fillText(chip.label, x + CHIP_PAD, y + CHIP_H / 2 + 1);
        ctx.font = '22px "Plex Bold"';
        ctx.fillStyle = theme.name;
        ctx.fillText(chip.value, x + CHIP_PAD + chip.lw + 10, y + CHIP_H / 2 + 1);
        x += chip.w + CHIP_GAP;
      }
      y += CHIP_H + CHIP_GAP;
    }
  }

  return canvas.toBuffer("image/png");
}

module.exports = { buildWelcomeCardImage, THEMES, DEFAULT_CARD, fillCardText, cleanText };
