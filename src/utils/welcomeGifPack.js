// 입퇴장 GIF 카드를 빠르게 만들기: 「움직이는 배경 묶음」(테마 배경 + 꽃잎·눈·색종이·별이 움직이는 장면)은
// 멤버와 상관없이 늘 같으므로 미리 만들어 두고, 알림이 올 때는 이 멤버 부분(사진·이름·문구·칩)만 얹는다.
//
//  묶음 하나 = 테마 × 카드 높이 칸(BUCKETS). 파일 이름: 「{테마}_h{높이}.cwg」(gzip).
//  어디서 가져오나(앞에서부터):
//   1) 메모리(최근 쓴 것 몇 개)
//   2) 봇 디스크 캐시 cache/welcome-gif/v{버전}/
//   3) 구글 공유 드라이브 「Chiyumi Bot」 › 「입퇴장 카드 GIF 템플릿」 › 「v{버전} 데이터」
//      (치유미 데이터 시트와 같은 공유 드라이브. 서비스 계정이 그 드라이브 멤버여야 읽을 수 있음)
//   4) 다 안 되면 봇이 직접 한 번 만들어 디스크에 둔다(1~2초, 그다음부터는 빠름)
//  묶음 만들기·드라이브 올리기는 scripts/welcome-gif-packs.js.
//
//  묶음 형식(gzip 풀기 전): "CWG1" | u16 W | u16 H | u16 장 수 | u16 장 간격(ms) | u16 색 수 | 색표(색 수×RGB)
//   | 첫 장 RGB(W×H×3) | 둘째 장부터: u32 바뀐 점 수, 위치(u32 × 수, y*W+x 오름차순), RGB(3 × 수)
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { createCanvas } = require("@napi-rs/canvas");

const PACK_VERSION = 1;
const SCALE = 0.75; // 디스코드는 채팅에서 이미지를 550px 안쪽으로 보여 주므로 GIF는 768px 폭이면 충분(만들기·파일 크기 절약)
const BUCKETS = [420, 520, 640, 820]; // 카드 높이 칸(디자인 좌표, 폭 1024 기준). 카드 높이 이상인 가장 작은 칸을 잘라 쓴다
const THEME_PALETTE = 127; // 배경 묶음 색 수(나머지 128색은 알림마다 멤버 부분에서 뽑음)
const TRANSPARENT = 255;
const CACHE_DIR = path.join(__dirname, "../../cache/welcome-gif", `v${PACK_VERSION}`);
const DRIVE_FOLDER = "입퇴장 카드 GIF 템플릿";
const DRIVE_DATA_FOLDER = `v${PACK_VERSION} 데이터`;

const packName = (theme, bucket) => `${theme}_h${bucket}.cwg`;
const bucketFor = (height) => BUCKETS.find((b) => b >= height) ?? null;

function parts() {
  return require("./welcomeCard").gifParts;
}
function themes() {
  return require("./welcomeCard").THEMES;
}

// ── 묶음 만들기 ───────────────────────────────────────────────
// GIF 배경: 카드 높이와 상관없이 같은 모양(그라데이션은 디자인 높이 640 기준, 은은한 원은 칸 아래쪽)
function drawGifBackdrop(ctx, theme, bucket) {
  const { WIDTH } = parts();
  const bg = ctx.createLinearGradient(0, 0, WIDTH, 640);
  bg.addColorStop(0, theme.bg[0]);
  bg.addColorStop(1, theme.bg[1]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, bucket);
  for (const [x, y, r, a] of [[230, 200, 250, 0.35], [WIDTH - 60, bucket - 20, 220, 0.3], [WIDTH * 0.7, 10, 130, 0.22]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = theme.blob;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// themeKey: THEMES 키(sakura 등), bucket: 디자인 높이. 반환: gzip된 묶음 Buffer
function buildPack(themeKey, bucket) {
  const { quantize } = require("gifenc");
  const { WIDTH, EFFECTS } = parts();
  const theme = themes()[themeKey];
  const effect = theme && EFFECTS[theme.animated];
  if (!effect) throw new Error(`GIF 템플릿이 아닌 테마: ${themeKey}`);
  const W = Math.round(WIDTH * SCALE);
  const H = Math.round(bucket * SCALE);
  const fakePlan = { height: bucket };
  const particles = effect.particles(fakePlan);
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  const rgbFrames = [];
  for (let f = 0; f < effect.frames; f += 1) {
    const t = f / effect.frames;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawGifBackdrop(ctx, theme, bucket);
    for (const p of particles) effect.draw(ctx, p, t, fakePlan);
    const rgba = ctx.getImageData(0, 0, W, H).data;
    const rgb = new Uint8Array(W * H * 3);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i];
      rgb[j + 1] = rgba[i + 1];
      rgb[j + 2] = rgba[i + 2];
    }
    rgbFrames.push(rgb);
  }

  // 배경 색표: 첫 장과 가운데 장에서 뽑는다
  const toRgba = (rgb) => {
    const out = new Uint8Array((rgb.length / 3) * 4);
    for (let i = 0, j = 0; j < rgb.length; i += 4, j += 3) {
      out[i] = rgb[j];
      out[i + 1] = rgb[j + 1];
      out[i + 2] = rgb[j + 2];
      out[i + 3] = 255;
    }
    return out;
  };
  const a = toRgba(rgbFrames[0]);
  const b = toRgba(rgbFrames[Math.floor(rgbFrames.length / 2)]);
  const sample = new Uint8Array(a.length + b.length);
  sample.set(a, 0);
  sample.set(b, a.length);
  const palette = quantize(sample, THEME_PALETTE);

  const chunks = [];
  const head = Buffer.alloc(14);
  head.write("CWG1", 0, "ascii");
  head.writeUInt16LE(W, 4);
  head.writeUInt16LE(H, 6);
  head.writeUInt16LE(effect.frames, 8);
  head.writeUInt16LE(effect.delay, 10);
  head.writeUInt16LE(palette.length, 12);
  chunks.push(head, Buffer.from(palette.flatMap((c) => [c[0], c[1], c[2]])), Buffer.from(rgbFrames[0]));
  for (let f = 1; f < rgbFrames.length; f += 1) {
    const prev = rgbFrames[f - 1];
    const cur = rgbFrames[f];
    const pos = [];
    for (let p = 0, j = 0; j < cur.length; p += 1, j += 3) {
      if (cur[j] !== prev[j] || cur[j + 1] !== prev[j + 1] || cur[j + 2] !== prev[j + 2]) pos.push(p);
    }
    const count = Buffer.alloc(4);
    count.writeUInt32LE(pos.length, 0);
    const posBuf = Buffer.alloc(pos.length * 4);
    const colBuf = Buffer.alloc(pos.length * 3);
    pos.forEach((p, i) => {
      posBuf.writeUInt32LE(p, i * 4);
      colBuf[i * 3] = cur[p * 3];
      colBuf[i * 3 + 1] = cur[p * 3 + 1];
      colBuf[i * 3 + 2] = cur[p * 3 + 2];
    });
    chunks.push(count, posBuf, colBuf);
  }
  return zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
}

function parsePack(gz) {
  const buf = zlib.gunzipSync(gz);
  if (buf.toString("ascii", 0, 4) !== "CWG1") throw new Error("GIF 배경 묶음 형식이 아니에요");
  const W = buf.readUInt16LE(4);
  const H = buf.readUInt16LE(6);
  const frames = buf.readUInt16LE(8);
  const delay = buf.readUInt16LE(10);
  const n = buf.readUInt16LE(12);
  let o = 14;
  const palette = [];
  for (let i = 0; i < n; i += 1, o += 3) palette.push([buf[o], buf[o + 1], buf[o + 2]]);
  const frame0 = new Uint8Array(buf.buffer, buf.byteOffset + o, W * H * 3);
  o += W * H * 3;
  const deltas = [];
  for (let f = 1; f < frames; f += 1) {
    const count = buf.readUInt32LE(o);
    o += 4;
    // 버퍼 위치가 4의 배수가 아닐 수 있어서 복사해서 Uint32Array로
    const pos = new Uint32Array(count);
    for (let i = 0; i < count; i += 1) pos[i] = buf.readUInt32LE(o + i * 4);
    o += count * 4;
    const rgb = new Uint8Array(buf.buffer, buf.byteOffset + o, count * 3);
    o += count * 3;
    deltas.push({ pos, rgb });
  }
  return { W, H, frames, delay, palette, frame0, deltas };
}

// ── 구글 공유 드라이브 ─────────────────────────────────────────
let driveAuth = null;
function driveClient(scope = "https://www.googleapis.com/auth/drive.readonly") {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !key || !process.env.GOOGLE_SHEET_ID) return null;
  if (!driveAuth || driveAuth.scope !== scope) {
    const { JWT } = require("google-auth-library");
    driveAuth = { scope, client: new JWT({ email, key: key.replace(/\\n/g, "\n"), scopes: [scope] }) };
  }
  return driveAuth.client;
}

async function driveFetch(pathAndQuery, options = {}, scope) {
  const client = driveClient(scope);
  if (!client) throw new Error("구글 서비스 계정 환경변수가 없어요");
  const { token } = await client.getAccessToken();
  const res = await fetch(`https://www.googleapis.com/${pathAndQuery}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
    signal: options.signal ?? AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Drive API ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  return res;
}

// 치유미 데이터 시트가 들어 있는 공유 드라이브 ID
async function sharedDriveId(scope) {
  const res = await driveFetch(`drive/v3/files/${process.env.GOOGLE_SHEET_ID}?supportsAllDrives=true&fields=driveId`, {}, scope);
  const { driveId } = await res.json();
  if (!driveId) throw new Error("치유미 데이터 시트가 공유 드라이브에 있지 않아요");
  return driveId;
}

async function findChild(driveId, parentId, name, { folder = false, scope } = {}) {
  const q = [`'${parentId}' in parents`, `name = '${name.replace(/'/g, "\\'")}'`, "trashed = false"];
  if (folder) q.push("mimeType = 'application/vnd.google-apps.folder'");
  const res = await driveFetch(
    `drive/v3/files?corpora=drive&driveId=${driveId}&includeItemsFromAllDrives=true&supportsAllDrives=true&fields=files(id,name,md5Checksum,size)&q=${encodeURIComponent(q.join(" and "))}`,
    {},
    scope,
  );
  return (await res.json()).files?.[0] ?? null;
}

// 「입퇴장 카드 GIF 템플릿 › v1 데이터」 폴더의 파일 목록(이름 → id). 1시간 기억
let listing = null;
async function driveListing() {
  if (listing && Date.now() - listing.at < 3600_000) return listing.files;
  const driveId = await sharedDriveId();
  const top = await findChild(driveId, driveId, DRIVE_FOLDER, { folder: true });
  if (!top) throw new Error(`공유 드라이브에 「${DRIVE_FOLDER}」 폴더가 없어요`);
  const data = await findChild(driveId, top.id, DRIVE_DATA_FOLDER, { folder: true });
  if (!data) throw new Error(`「${DRIVE_FOLDER}」 안에 「${DRIVE_DATA_FOLDER}」 폴더가 없어요`);
  const res = await driveFetch(
    `drive/v3/files?corpora=drive&driveId=${driveId}&includeItemsFromAllDrives=true&supportsAllDrives=true&pageSize=200&fields=files(id,name,size)&q=${encodeURIComponent(`'${data.id}' in parents and trashed = false`)}`,
  );
  const files = new Map(((await res.json()).files ?? []).map((f) => [f.name, f.id]));
  listing = { files, at: Date.now() };
  return files;
}

async function downloadFromDrive(name) {
  const files = await driveListing();
  const id = files.get(name);
  if (!id) throw new Error(`드라이브에 ${name}이 없어요`);
  const res = await driveFetch(`drive/v3/files/${id}?alt=media&supportsAllDrives=true`);
  return Buffer.from(await res.arrayBuffer());
}

// ── 묶음 가져오기(메모리 → 디스크 → 드라이브 → 직접 만들기) ─────────────
const memory = new Map(); // name → 풀어 둔 묶음(최근 것 MEMORY_MAX개)
const MEMORY_MAX = 2; // 풀어 둔 묶음은 수~십수 MB라 최근 2개만 메모리에 둔다
const loading = new Map(); // 같은 묶음을 동시에 두 번 받지 않게

function remember(name, pack) {
  memory.delete(name);
  memory.set(name, pack);
  while (memory.size > MEMORY_MAX) memory.delete(memory.keys().next().value);
}

async function loadPack(themeKey, bucket) {
  const name = packName(themeKey, bucket);
  if (memory.has(name)) {
    const pack = memory.get(name);
    remember(name, pack);
    return pack;
  }
  if (loading.has(name)) return loading.get(name);
  const job = (async () => {
    const file = path.join(CACHE_DIR, name);
    let gz = null;
    try {
      gz = fs.readFileSync(file);
    } catch {
      gz = null;
    }
    if (!gz) {
      try {
        gz = await downloadFromDrive(name);
      } catch (err) {
        console.error(`[입퇴장 GIF] 드라이브에서 ${name}을 못 받아 직접 만들어요:`, err.message);
        gz = buildPack(themeKey, bucket);
      }
      try {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(file, gz);
      } catch (err) {
        console.error(`[입퇴장 GIF] ${name} 디스크 저장 실패:`, err.message);
      }
    }
    const pack = parsePack(gz);
    remember(name, pack);
    return pack;
  })().finally(() => loading.delete(name));
  loading.set(name, job);
  return job;
}

// 봇이 켜질 때 모든 묶음을 디스크에 받아 둔다(이미 있으면 건너뜀). 실패해도 알림 때 다시 시도
async function prewarmWelcomeGifPacks() {
  const keys = Object.entries(themes())
    .filter(([, t]) => t.animated)
    .map(([k]) => k);
  let got = 0;
  for (const key of keys) {
    for (const bucket of BUCKETS) {
      const name = packName(key, bucket);
      const file = path.join(CACHE_DIR, name);
      if (fs.existsSync(file)) continue;
      try {
        const gz = await downloadFromDrive(name);
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(file, gz);
        got += 1;
      } catch (err) {
        console.error(`[입퇴장 GIF] 미리 받기 실패(${name}):`, err.message);
        return;
      }
    }
  }
  if (got) console.log(`[입퇴장 GIF] 드라이브에서 배경 묶음 ${got}개를 받아 두었어요`);
}

// ── 알림마다: 묶음 위에 이 멤버 부분을 얹어 GIF로 ───────────────────
function nearestFactory(palette) {
  const cache = new Map();
  return (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx !== undefined) return idx;
    let best = Infinity;
    for (let i = 0; i < palette.length; i += 1) {
      const c = palette[i];
      const dr = c[0] - r;
      const dg = c[1] - g;
      const db = c[2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    cache.set(key, idx);
    return idx;
  };
}

// plan: welcomeCard.planCard 결과. 반환: GIF Buffer, 높이가 칸을 넘는 등으로 못 하면 null(처음부터 그리기로)
async function renderGifFast(plan) {
  const { GIFEncoder, quantize } = require("gifenc");
  const { WIDTH, BAYER4, roundedRect, drawPaw, drawForeground, drawBadge } = parts();
  const themeKey = Object.entries(themes()).find(([, t]) => t === plan.theme)?.[0];
  const bucket = bucketFor(plan.height);
  if (!themeKey || !bucket) return null;
  const pack = await loadPack(themeKey, bucket);
  const W = pack.W;
  const H = Math.min(pack.H, Math.round(plan.height * SCALE));
  const N = W * H;

  // 멤버 부분(사진·이름·문구·칩·스티커·발자국)과 둥근 모서리 모양을 투명 바탕에 한 번 그린다
  const fg = createCanvas(W, H);
  const fctx = fg.getContext("2d");
  fctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  roundedRect(fctx, 0, 0, WIDTH, plan.height, 36);
  fctx.clip();
  drawPaw(fctx, WIDTH - 90, plan.topH - 60, 1.2, plan.theme.deco, 0.18);
  drawPaw(fctx, WIDTH - 170, plan.topH - 20, 0.75, plan.theme.deco, 0.14);
  drawForeground(fctx, plan);
  drawBadge(fctx, plan);
  const fgData = fctx.getImageData(0, 0, W, H).data;
  const mask = createCanvas(W, H);
  const mctx = mask.getContext("2d");
  mctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  roundedRect(mctx, 0, 0, WIDTH, plan.height, 36);
  mctx.fillStyle = "#000";
  mctx.fill();
  const maskData = mctx.getImageData(0, 0, W, H).data;

  // 지금 배경 장(잘라 쓴 높이만큼)과, 배경 위에 멤버 부분을 얹은 색
  const layer = new Uint8Array(pack.frame0.subarray(0, N * 3));
  const compose = (p, out, o) => {
    const a = fgData[p * 4 + 3] / 255;
    const j = p * 3;
    out[o] = fgData[p * 4] * a + layer[j] * (1 - a);
    out[o + 1] = fgData[p * 4 + 1] * a + layer[j + 1] * (1 - a);
    out[o + 2] = fgData[p * 4 + 2] * a + layer[j + 2] * (1 - a);
  };

  // 첫 장 전체 색 → 멤버 부분 색 128개 + 배경 묶음 색 127개 = 255색, 255번은 투명
  const first = new Uint8Array(N * 4);
  for (let p = 0; p < N; p += 1) {
    compose(p, first, p * 4);
    first[p * 4 + 3] = 255;
  }
  const palette = [...pack.palette, ...quantize(first, 128)].slice(0, 255);
  while (palette.length < 255) palette.push([0, 0, 0]);
  const nearest = nearestFactory(palette);
  // 4×4 무늬로 살짝 흩뿌려 그라데이션 줄무늬를 줄인다(점 위치마다 늘 같은 값)
  const ditherAt = (p) => (BAYER4[(((p / W) | 0) & 3) * 4 + ((p % W) & 3)] / 16 - 0.47) * 9;
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);
  const indexOf = (p, src, o) => {
    const d = ditherAt(p);
    return nearest(clamp(src[o] + d), clamp(src[o + 1] + d), clamp(src[o + 2] + d));
  };

  const gif = GIFEncoder();
  const full = [...palette, [0, 0, 0]];
  const prev = new Uint8Array(N);
  for (let p = 0; p < N; p += 1) prev[p] = maskData[p * 4 + 3] < 128 ? TRANSPARENT : indexOf(p, first, p * 4);
  gif.writeFrame(prev, W, H, { palette: full, delay: pack.delay, transparent: true, transparentIndex: TRANSPARENT, dispose: 1, repeat: 0 });

  // 둘째 장부터: 배경 묶음에서 바뀐 점만 다시 계산, 색 번호가 같으면 투명(앞 장 그대로)
  const tmp = new Uint8Array(3);
  for (const { pos, rgb } of pack.deltas) {
    const out = new Uint8Array(N).fill(TRANSPARENT);
    for (let i = 0; i < pos.length; i += 1) {
      const p = pos[i];
      if (p >= N) break; // 위치는 오름차순이라 잘라 낸 높이 밖이면 끝
      const j = p * 3;
      layer[j] = rgb[i * 3];
      layer[j + 1] = rgb[i * 3 + 1];
      layer[j + 2] = rgb[i * 3 + 2];
      if (maskData[p * 4 + 3] < 128 || fgData[p * 4 + 3] === 255) continue; // 모서리 밖이거나 멤버 부분에 완전히 가려짐
      compose(p, tmp, 0);
      const idx = indexOf(p, tmp, 0);
      if (idx !== prev[p]) {
        out[p] = idx;
        prev[p] = idx;
      }
    }
    gif.writeFrame(out, W, H, { delay: pack.delay, transparent: true, transparentIndex: TRANSPARENT, dispose: 1 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

module.exports = {
  PACK_VERSION,
  BUCKETS,
  SCALE,
  DRIVE_FOLDER,
  DRIVE_DATA_FOLDER,
  packName,
  buildPack,
  parsePack,
  loadPack,
  renderGifFast,
  prewarmWelcomeGifPacks,
  // scripts/welcome-gif-packs.js(드라이브에 올리기)에서 쓴다
  driveFetch,
  sharedDriveId,
  findChild,
};
