// 입퇴장 GIF 카드를 빠르게 만들기: 「움직이는 배경 묶음」(테마 배경 + 꽃잎·눈·색종이·별·풍선이 움직이는 장면)은
// 멤버와 상관없이 늘 같으므로 미리 만들어 두고, 알림이 올 때는 이 멤버 부분(사진·이름·문구·칩)과
// 치유미 표시(고양이 귀·도는 반짝이·살랑이는 스티커, 작은 범위만 장마다 다시 그림)만 얹는다.
//
//  묶음 하나 = 테마 × 카드 높이 칸(BUCKETS). 파일 이름: 「{테마}_h{높이}.cwg」(gzip).
//  어디서 가져오나(앞에서부터):
//   1) 메모리(최근 쓴 것 몇 개)
//   2) 봇 디스크 캐시 cache/welcome-gif/v{버전}/
//   3) 구글 공유 드라이브 「Chiyumi Bot」 › 「입퇴장 카드 GIF 템플릿」 › 「v{버전} 데이터」
//      (치유미 데이터 시트와 같은 공유 드라이브. 서비스 계정이 그 드라이브 멤버여야 읽을 수 있음)
//   4) 다 안 되면 봇이 직접 한 번 만들어 디스크에 둔다(몇 초, 그다음부터는 빠름)
//  묶음 만들기·드라이브 올리기는 scripts/welcome-gif-packs.js.
//
//  묶음 형식 v2(gzip 풀기 전): "CWG2" | u16 W | u16 H | u16 장 수 | u16 장 간격(ms) | u16 색 수 | 색표(색 수×RGB)
//   | 첫 장 색 번호(W×H, 무늬 흩뿌림까지 해 둔 것) | 둘째 장부터: u32 구간 수, 구간(u32 시작 + u16 길이) × 수, 바뀐 색 번호들
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { createCanvas } = require("@napi-rs/canvas");

const PACK_VERSION = 2;
const SCALE = 0.75; // 디스코드는 채팅에서 이미지를 550px 안쪽으로 보여 주므로 GIF는 768px 폭이면 충분(만들기·파일 크기 절약)
const BUCKETS = [420, 520, 640, 820]; // 카드 높이 칸(디자인 좌표, 폭 1024 기준). 카드 높이 이상인 가장 작은 칸을 잘라 쓴다
const THEME_PALETTE = 127; // 배경 묶음 색 수(나머지 128색은 알림마다 멤버 부분에서 뽑음)
const TRANSPARENT = 255;
const CACHE_ROOT = path.join(__dirname, "../../cache/welcome-gif");
const CACHE_DIR = path.join(CACHE_ROOT, `v${PACK_VERSION}`);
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
function animatedThemeKeys() {
  return Object.entries(themes())
    .filter(([, t]) => t.animated)
    .map(([k]) => k);
}

// 무늬 흩뿌림 값(점 위치마다 늘 같음) — 그라데이션 줄무늬를 줄인다
// (welcomeCard.js의 느린 길과 같은 4×4 바이어 무늬)
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v / 16 - 0.47) * 9);
function ditherAt(p, W) {
  return DITHER[(((p / W) | 0) & 3) * 4 + ((p % W) & 3)];
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

// 가장 가까운 색 번호(빨강·초록·파랑 6비트씩 묶어 기억 — 같은 색을 다시 찾지 않게)
function nearestFactory(palette) {
  const cache = new Int16Array(1 << 18).fill(-1);
  const flat = palette.flatMap((c) => c);
  const n = palette.length;
  return (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const hit = cache[key];
    if (hit >= 0) return hit;
    let best = Infinity;
    let idx = 0;
    for (let i = 0, j = 0; i < n; i += 1, j += 3) {
      const dr = flat[j] - r;
      const dg = flat[j + 1] - g;
      const db = flat[j + 2] - b;
      const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    cache[key] = idx;
    return idx;
  };
}

// ── 묶음 만들기 ───────────────────────────────────────────────
// themeKey: THEMES 키(sakura 등), bucket: 디자인 높이. 반환: gzip된 묶음 Buffer
function buildPack(themeKey, bucket) {
  const { quantize } = require("gifenc");
  const { EFFECTS, drawGifScene } = parts();
  const theme = themes()[themeKey];
  const effect = theme && EFFECTS[theme.animated];
  if (!effect) throw new Error(`GIF 템플릿이 아닌 테마: ${themeKey}`);
  const W = Math.round(1024 * SCALE);
  const H = Math.round(bucket * SCALE);
  const N = W * H;
  const state = effect.setup();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  const render = (f) => {
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    drawGifScene(ctx, theme, state, f / effect.frames, bucket);
    return ctx.getImageData(0, 0, W, H).data;
  };

  // 배경 색표: 세 장(처음·1/3·2/3)에서 뽑는다
  const picks = [0, Math.floor(effect.frames / 3), Math.floor((effect.frames * 2) / 3)];
  const sample = new Uint8Array(N * 4 * picks.length);
  picks.forEach((f, i) => sample.set(render(f), N * 4 * i));
  const palette = quantize(sample, THEME_PALETTE);
  const nearest = nearestFactory(palette);
  const toIndex = (rgba) => {
    const out = new Uint8Array(N);
    for (let p = 0, i = 0; p < N; p += 1, i += 4) {
      const d = ditherAt(p, W);
      out[p] = nearest(clamp255(rgba[i] + d), clamp255(rgba[i + 1] + d), clamp255(rgba[i + 2] + d));
    }
    return out;
  };

  const head = Buffer.alloc(14);
  head.write("CWG2", 0, "ascii");
  head.writeUInt16LE(W, 4);
  head.writeUInt16LE(H, 6);
  head.writeUInt16LE(effect.frames, 8);
  head.writeUInt16LE(effect.delay, 10);
  head.writeUInt16LE(palette.length, 12);
  let prev = toIndex(render(0));
  const chunks = [head, Buffer.from(palette.flatMap((c) => [c[0], c[1], c[2]])), Buffer.from(prev)];
  for (let f = 1; f < effect.frames; f += 1) {
    const cur = toIndex(render(f));
    const runs = [];
    const vals = [];
    for (let p = 0; p < N; p += 1) {
      if (cur[p] === prev[p]) continue;
      const last = runs[runs.length - 1];
      if (last && last[0] + last[1] === p && last[1] < 65535) last[1] += 1;
      else runs.push([p, 1]);
      vals.push(cur[p]);
    }
    const runBuf = Buffer.alloc(4 + runs.length * 6);
    runBuf.writeUInt32LE(runs.length, 0);
    runs.forEach(([s, l], i) => {
      runBuf.writeUInt32LE(s, 4 + i * 6);
      runBuf.writeUInt16LE(l, 8 + i * 6);
    });
    chunks.push(runBuf, Buffer.from(vals));
    prev = cur;
  }
  return zlib.gzipSync(Buffer.concat(chunks), { level: 9 });
}

function parsePack(gz) {
  const buf = zlib.gunzipSync(gz);
  if (buf.toString("ascii", 0, 4) !== "CWG2") throw new Error("GIF 배경 묶음 형식이 아니에요");
  const W = buf.readUInt16LE(4);
  const H = buf.readUInt16LE(6);
  const frames = buf.readUInt16LE(8);
  const delay = buf.readUInt16LE(10);
  const n = buf.readUInt16LE(12);
  let o = 14;
  const palette = [];
  for (let i = 0; i < n; i += 1, o += 3) palette.push([buf[o], buf[o + 1], buf[o + 2]]);
  const frame0 = new Uint8Array(buf.buffer, buf.byteOffset + o, W * H);
  o += W * H;
  const deltas = [];
  for (let f = 1; f < frames; f += 1) {
    const count = buf.readUInt32LE(o);
    o += 4;
    const starts = new Uint32Array(count);
    const lens = new Uint16Array(count);
    let total = 0;
    for (let i = 0; i < count; i += 1, o += 6) {
      starts[i] = buf.readUInt32LE(o);
      lens[i] = buf.readUInt16LE(o + 4);
      total += lens[i];
    }
    deltas.push({ starts, lens, vals: new Uint8Array(buf.buffer, buf.byteOffset + o, total) });
    o += total;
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

// 「입퇴장 카드 GIF 템플릿 › v{버전} 데이터」 폴더의 파일 목록(이름 → id). 1시간 기억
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
const MEMORY_MAX = 3; // 풀어 둔 묶음은 1~5MB 정도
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

// 봇이 켜질 때 모든 묶음을 디스크에 받아 둔다(이미 있으면 건너뜀). 지난 버전 캐시 폴더는 지운다. 실패해도 알림 때 다시 시도
async function prewarmWelcomeGifPacks() {
  try {
    for (const dir of fs.readdirSync(CACHE_ROOT)) {
      if (/^v\d+$/.test(dir) && dir !== `v${PACK_VERSION}`) {
        fs.rmSync(path.join(CACHE_ROOT, dir), { recursive: true, force: true });
        console.log(`[입퇴장 GIF] 지난 배경 묶음 캐시(${dir})를 지웠어요`);
      }
    }
  } catch {
    // 캐시 폴더가 아직 없음
  }
  let got = 0;
  for (const key of animatedThemeKeys()) {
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

// ── 알림마다: 묶음 위에 이 멤버 부분 + 치유미 표시를 얹어 GIF로 ───────────────────
// 한 점의 색 = 배경(묶음 색 번호) → 고양이 귀(under) → 멤버 부분(fg) → 반짝이·스티커(over).
// 장마다 「배경이 바뀐 점」과 「치유미 표시가 지금이나 앞 장에 있던 점」만 다시 계산한다.
// plan: welcomeCard.planCard 결과. 반환: GIF Buffer, 높이가 칸을 넘는 등으로 못 하면 null(처음부터 그리기로)
async function renderGifFast(plan) {
  const { GIFEncoder, quantize } = require("gifenc");
  const { WIDTH, roundedRect, drawForeground, drawGifStatic, liveParts } = parts();
  const themeKey = Object.entries(themes()).find(([, t]) => t === plan.theme)?.[0];
  const bucket = bucketFor(plan.height);
  if (!themeKey || !bucket) return null;
  const pack = await loadPack(themeKey, bucket);
  const W = pack.W;
  const H = Math.min(pack.H, Math.round(plan.height * SCALE));
  const N = W * H;
  const scaled = (c) => {
    c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    return c;
  };

  // 멤버 부분(테마 고정 장식·발자국·사진·이름·문구·칩)과 둥근 모서리 모양을 한 번 그린다
  const fctx = scaled(createCanvas(W, H).getContext("2d"));
  roundedRect(fctx, 0, 0, WIDTH, plan.height, 36);
  fctx.clip();
  drawGifStatic(fctx, plan);
  drawForeground(fctx, plan);
  const fg = fctx.getImageData(0, 0, W, H).data;
  const mctx = scaled(createCanvas(W, H).getContext("2d"));
  roundedRect(mctx, 0, 0, WIDTH, plan.height, 36);
  mctx.fillStyle = "#000";
  mctx.fill();
  const maskData = mctx.getImageData(0, 0, W, H).data;
  const inside = new Uint8Array(N);
  for (let p = 0; p < N; p += 1) inside[p] = maskData[p * 4 + 3] >= 128 ? 1 : 0;

  // 치유미 표시: 조각마다 모양(state)이 바뀐 장에만 그 범위를 지우고 다시 그린다
  const live = liveParts(plan).map((part) => ({ ...part, prevState: undefined, prevRects: [] }));
  const layers = {
    under: { ctx: scaled(createCanvas(W, H).getContext("2d")), data: new Uint8ClampedArray(N * 4) },
    over: { ctx: scaled(createCanvas(W, H).getContext("2d")), data: new Uint8ClampedArray(N * 4) },
  };
  const toPixels = ([x, y, w, h]) => {
    const x0 = Math.max(0, Math.floor(x * SCALE));
    const y0 = Math.max(0, Math.floor(y * SCALE));
    const x1 = Math.min(W, Math.ceil((x + w) * SCALE));
    const y1 = Math.min(H, Math.ceil((y + h) * SCALE));
    return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  let under = layers.under.data;
  let over = layers.over.data;
  // 반환: 이번 장에 다시 그린 범위들(픽셀)
  const paintLive = (t) => {
    const dirty = { under: [], over: [] };
    for (const part of live) {
      const state = part.state(t);
      if (state === part.prevState) continue;
      const rects = part.rects(t).map(toPixels).filter(Boolean);
      dirty[part.layer].push(...part.prevRects, ...rects);
      part.prevState = state;
      part.prevRects = rects;
    }
    for (const name of ["under", "over"]) {
      const rects = mergeRects(dirty[name]);
      dirty[name] = rects;
      if (!rects.length) continue;
      const { ctx, data } = layers[name];
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      for (const r of rects) {
        ctx.clearRect(r.x, r.y, r.w, r.h);
        ctx.rect(r.x, r.y, r.w, r.h);
      }
      ctx.clip();
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      // 다시 그리는 범위에 걸친 조각만 그린다(걸리지 않은 조각은 그 범위에 아무것도 안 그림)
      const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const part of live) {
        if (part.layer === name && part.prevRects.some((pr) => rects.some((r) => hits(pr, r)))) part.draw(ctx, t);
      }
      ctx.restore();
      // 범위가 크면 한 번에 통째로 읽는 편이 빠르다
      const area = rects.reduce((a, r) => a + r.w * r.h, 0);
      if (rects.length > 2 && area > N / 8) {
        layers[name].data = ctx.getImageData(0, 0, W, H).data;
      } else {
        for (const r of rects) {
          const d = ctx.getImageData(r.x, r.y, r.w, r.h).data;
          for (let yy = 0; yy < r.h; yy += 1) data.set(d.subarray(yy * r.w * 4, (yy + 1) * r.w * 4), ((r.y + yy) * W + r.x) * 4);
        }
      }
    }
    under = layers.under.data;
    over = layers.over.data;
    return [...dirty.under, ...dirty.over];
  };

  // 색표: 배경 묶음 색(최대 127) + 멤버 부분·치유미 표시에서 뽑은 128색 = 255색, 255번은 투명
  const bg = new Uint8Array(pack.frame0.subarray(0, N));
  const bgPal = pack.palette;
  paintLive(0);
  const c3 = [0, 0, 0];
  const blend = (src, p4) => {
    const a = src[p4 + 3] / 255;
    c3[0] += (src[p4] - c3[0]) * a;
    c3[1] += (src[p4 + 1] - c3[1]) * a;
    c3[2] += (src[p4 + 2] - c3[2]) * a;
  };
  const composite = (p) => {
    const b = bgPal[bg[p]];
    c3[0] = b[0];
    c3[1] = b[1];
    c3[2] = b[2];
    const p4 = p * 4;
    if (under[p4 + 3]) blend(under, p4);
    if (fg[p4 + 3]) blend(fg, p4);
    if (over[p4 + 3]) blend(over, p4);
    return c3;
  };
  const covered = (p) => inside[p] && (fg[p * 4 + 3] || under[p * 4 + 3] || over[p * 4 + 3]);
  let sampleCount = 0;
  for (let p = 0; p < N; p += 1) if (covered(p)) sampleCount += 1;
  const sample = new Uint8Array(Math.max(1, sampleCount) * 4);
  for (let p = 0, k = 0; p < N; p += 1) {
    if (!covered(p)) continue;
    const c = composite(p);
    sample[k] = c[0];
    sample[k + 1] = c[1];
    sample[k + 2] = c[2];
    sample[k + 3] = 255;
    k += 4;
  }
  const palette = [...bgPal, ...quantize(sample, 128)].slice(0, 255);
  while (palette.length < 255) palette.push([0, 0, 0]);
  const nearest = nearestFactory(palette);

  // 한 점의 색 번호. 아무것도 안 얹힌 배경은 묶음 번호 그대로(이미 흩뿌림까지 된 색), 가려진 멤버 부분은 한 번만 계산
  const fgIndex = new Int16Array(N).fill(-1);
  const indexAt = (p) => {
    const p4 = p * 4;
    const fa = fg[p4 + 3];
    const oa = over[p4 + 3];
    if (!oa) {
      if (!fa && !under[p4 + 3]) return bg[p];
      if (fa === 255 && fgIndex[p] >= 0) return fgIndex[p];
    }
    const c = composite(p);
    const d = ditherAt(p, W);
    const idx = nearest(clamp255(c[0] + d), clamp255(c[1] + d), clamp255(c[2] + d));
    if (fa === 255 && !oa) fgIndex[p] = idx;
    return idx;
  };

  const gif = GIFEncoder();
  const shown = new Uint8Array(N);
  for (let p = 0; p < N; p += 1) shown[p] = inside[p] ? indexAt(p) : TRANSPARENT;
  gif.writeFrame(shown, W, H, { palette: [...palette, [0, 0, 0]], delay: pack.delay, transparent: true, transparentIndex: TRANSPARENT, dispose: 1, repeat: 0 });

  const mark = new Uint32Array(N);
  const dirty = new Int32Array(N);
  const changed = new Int32Array(N);
  let count = 0;
  let stamp = 0;
  const touch = (p) => {
    if (inside[p] && mark[p] !== stamp) {
      mark[p] = stamp;
      dirty[count++] = p;
    }
  };
  for (let f = 1; f < pack.frames; f += 1) {
    stamp += 1;
    count = 0;
    // 배경 묶음에서 바뀐 점(구간은 위치 오름차순이라 잘라 낸 높이 밖이면 끝)
    const { starts, lens, vals } = pack.deltas[f - 1];
    for (let i = 0, k = 0; i < starts.length; k += lens[i], i += 1) {
      const s = starts[i];
      if (s >= N) break;
      const end = Math.min(N, s + lens[i]);
      for (let p = s, j = k; p < end; p += 1, j += 1) {
        bg[p] = vals[j];
        touch(p);
      }
    }
    for (const r of paintLive(f / pack.frames)) {
      for (let yy = r.y; yy < r.y + r.h; yy += 1) for (let p = yy * W + r.x, end = p + r.w; p < end; p += 1) touch(p);
    }
    // 바뀐 점만 담고, 그 점들을 감싸는 네모만 장으로 쓴다(나머지는 앞 장 그대로)
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    let nChanged = 0;
    for (let i = 0; i < count; i += 1) {
      const p = dirty[i];
      const idx = indexAt(p);
      if (idx === shown[p]) continue;
      shown[p] = idx;
      changed[nChanged++] = p;
      const x = p % W;
      const y = (p / W) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 < 0) {
      x0 = 0;
      y0 = 0;
      x1 = 0;
      y1 = 0;
    }
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    const out = new Uint8Array(rw * rh).fill(TRANSPARENT);
    for (let i = 0; i < nChanged; i += 1) {
      const p = changed[i];
      out[(((p / W) | 0) - y0) * rw + ((p % W) - x0)] = shown[p];
    }
    writeRegion(gif, out, x0, y0, rw, rh, { delay: pack.delay, transparent: true, transparentIndex: TRANSPARENT, dispose: 1 });
  }
  gif.finish();
  return Buffer.from(gif.bytes());
}

// 겹치거나 가까운 네모(16px 안)를 하나로 합친다(그림 읽기 횟수 줄이기)
function mergeRects(list) {
  const rects = list.map((r) => ({ ...r }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < rects.length && !merged; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (a.x <= b.x + b.w + 16 && b.x <= a.x + a.w + 16 && a.y <= b.y + b.h + 16 && b.y <= a.y + a.h + 16) {
          const x = Math.min(a.x, b.x);
          const y = Math.min(a.y, b.y);
          rects[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
          rects.splice(j, 1);
          merged = true;
          break;
        }
      }
    }
  }
  return rects;
}

// gifenc는 장을 늘 왼쪽 위(0, 0)에 두므로, 작은 네모 장을 쓴 뒤 그 장의 위치(이미지 설명 블록)를 고쳐 쓴다
function writeRegion(gif, index, x, y, w, h, opts) {
  const before = gif.bytesView().length;
  gif.writeFrame(index, w, h, opts);
  const view = gif.bytesView();
  const at = before + 8; // 그래픽 제어 블록(8바이트) 다음이 이미지 설명 블록(0x2c)
  if (view[at] !== 0x2c) throw new Error("GIF 장 위치를 고치지 못했어요");
  view[at + 1] = x & 255;
  view[at + 2] = x >> 8;
  view[at + 3] = y & 255;
  view[at + 4] = y >> 8;
}

module.exports = {
  PACK_VERSION,
  BUCKETS,
  SCALE,
  DRIVE_FOLDER,
  DRIVE_DATA_FOLDER,
  packName,
  animatedThemeKeys,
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
