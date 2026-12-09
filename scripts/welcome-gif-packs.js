// 입퇴장 GIF 템플릿의 「움직이는 배경 묶음」을 만들고 구글 공유 드라이브에 정리해 올린다.
//   node scripts/welcome-gif-packs.js build    → cache/welcome-gif/v{버전}/ 에 묶음(GIF 테마 수 × 높이 칸 4) + 미리보기 GIF 만들기
//   node scripts/welcome-gif-packs.js upload   → 공유 드라이브에 폴더를 만들고(없을 때만) 같은 이름 파일은 덮어 올리기,
//                                                지난 버전 「v{n} 데이터」 폴더와 지금 없는 테마의 미리보기는 휴지통으로
//   node scripts/welcome-gif-packs.js check    → 드라이브에 올라간 파일 목록 보기
// 드라이브 정리(치유미 데이터 시트가 있는 공유 드라이브 「Chiyumi Bot」):
//   입퇴장 카드 GIF 템플릿/
//     ├ 안내.txt          — 무엇인지, 손으로 고치지 말 것, 다시 만드는 법
//     ├ 미리보기/         — 사람이 보는 예시 GIF(테마별 1개)
//     └ v{버전} 데이터/   — 봇이 받아 쓰는 묶음(.cwg). 형식·배경이 바뀌면 버전을 올려 새 폴더로
// 서비스 계정(GOOGLE_SERVICE_ACCOUNT_EMAIL)이 그 공유 드라이브의 「콘텐츠 관리자」 이상이어야 올릴 수 있다.
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const {
  PACK_VERSION, BUCKETS, DRIVE_FOLDER, DRIVE_DATA_FOLDER, packName, buildPack, driveFetch, sharedDriveId, findChild,
} = require("../src/utils/welcomeGifPack");
const { THEMES, buildWelcomeCardImage } = require("../src/utils/welcomeCard");

const OUT = path.join(__dirname, "../cache/welcome-gif", `v${PACK_VERSION}`);
const PREVIEW_DIR = path.join(__dirname, "../cache/welcome-gif/preview");
const SCOPE = "https://www.googleapis.com/auth/drive";
const PREVIEW_FOLDER = "미리보기";
const GIF_THEMES = Object.entries(THEMES).filter(([, t]) => t.animated);

const README = `치유미 입퇴장 카드 GIF 템플릿

이 폴더는 치유미 봇이 쓰는 자료예요. 손으로 고치거나 지우지 마세요.

- v${PACK_VERSION} 데이터: 움직이는 GIF 카드의 배경(꽃잎·눈·색종이·별·고양이 별자리·고양이 풍선이 움직이는 장면)을 미리 만들어 둔 묶음이에요.
  봇은 입퇴장 알림 때 이 배경 위에 들어온 멤버의 사진·이름·문구와 치유미 표시(고양이 귀·도는 반짝이·통통 스티커)만 얹어서 빠르게 GIF를 만들어요.
  파일 이름: 테마_h카드높이.cwg (테마 ${GIF_THEMES.map(([k, t]) => `${k}=${t.label}`).join(", ")} / 높이 ${BUCKETS.join("·")})
- 미리보기: 테마마다 예시 카드 GIF예요(사람이 보는 용도, 봇은 쓰지 않아요).

다시 만들기: 봇 저장소에서 node scripts/welcome-gif-packs.js build 후 upload
배경 모양이나 형식을 바꾸면 src/utils/welcomeGifPack.js의 PACK_VERSION을 올려서 새 「v버전 데이터」 폴더로 올려요.
`;

async function build() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(PREVIEW_DIR, { recursive: true });
  for (const [key, theme] of GIF_THEMES) {
    for (const bucket of BUCKETS) {
      const t0 = Date.now();
      const gz = buildPack(key, bucket);
      fs.writeFileSync(path.join(OUT, packName(key, bucket)), gz);
      console.log(`묶음 ${packName(key, bucket)}  ${(gz.length / 1024).toFixed(0)}KB  ${Date.now() - t0}ms`);
    }
    const { buffer } = await buildWelcomeCardImage({
      type: "join",
      avatarUrl: "https://cdn.discordapp.com/embed/avatars/1.png",
      displayName: "새 멤버",
      username: "new_member",
      guildName: "치유미 카페",
      memberCount: 128,
      card: { theme: key },
      message: "새 멤버님 치유미 카페에 오신 걸 환영해요!",
      info: [
        { icon: "calendar", label: "계정 생성일", value: "2023년 5월 3일" },
        { icon: "door", label: "서버 입장일", value: "2026년 12월 7일" },
      ],
    });
    fs.writeFileSync(path.join(PREVIEW_DIR, `${theme.label}.gif`), buffer);
    console.log(`미리보기 ${theme.label}.gif  ${(buffer.length / 1024).toFixed(0)}KB`);
  }
}

async function ensureFolder(driveId, parentId, name) {
  const found = await findChild(driveId, parentId, name, { folder: true, scope: SCOPE });
  if (found) return found.id;
  const res = await driveFetch(
    "drive/v3/files?supportsAllDrives=true&fields=id",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
    },
    SCOPE,
  );
  console.log(`폴더 만듦: ${name}`);
  return (await res.json()).id;
}

// 같은 이름이 있으면 내용만 바꾸고(파일 ID 유지), 없으면 새로 올린다
async function putFile(driveId, parentId, name, data, mimeType) {
  const found = await findChild(driveId, parentId, name, { scope: SCOPE });
  const boundary = `cwg${Date.now()}`;
  const meta = found ? { name } : { name, parents: [parentId] };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const url = found
    ? `upload/drive/v3/files/${found.id}?uploadType=multipart&supportsAllDrives=true`
    : "upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true";
  await driveFetch(url, { method: found ? "PATCH" : "POST", headers: { "Content-Type": `multipart/related; boundary=${boundary}` }, body, signal: AbortSignal.timeout(120000) }, SCOPE);
  console.log(`${found ? "바꿈" : "올림"}: ${name} (${(data.length / 1024).toFixed(0)}KB)`);
}

async function listChildren(driveId, parentId) {
  const res = await driveFetch(
    `drive/v3/files?corpora=drive&driveId=${driveId}&includeItemsFromAllDrives=true&supportsAllDrives=true&pageSize=200&fields=files(id,name,mimeType,size)&orderBy=name&q=${encodeURIComponent(`'${parentId}' in parents and trashed = false`)}`,
    {},
    SCOPE,
  );
  return (await res.json()).files ?? [];
}

// 휴지통으로(공유 드라이브 휴지통에서 30일 동안 되살릴 수 있음)
async function trash(file) {
  await driveFetch(
    `drive/v3/files/${file.id}?supportsAllDrives=true`,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) },
    SCOPE,
  );
  console.log(`휴지통으로: ${file.name}`);
}

async function upload() {
  const driveId = await sharedDriveId(SCOPE);
  const top = await ensureFolder(driveId, driveId, DRIVE_FOLDER);
  const dataFolder = await ensureFolder(driveId, top, DRIVE_DATA_FOLDER);
  const previewFolder = await ensureFolder(driveId, top, PREVIEW_FOLDER);
  await putFile(driveId, top, "안내.txt", Buffer.from(README, "utf8"), "text/plain");
  for (const [key] of GIF_THEMES) {
    for (const bucket of BUCKETS) {
      const name = packName(key, bucket);
      await putFile(driveId, dataFolder, name, fs.readFileSync(path.join(OUT, name)), "application/octet-stream");
    }
  }
  for (const [, theme] of GIF_THEMES) {
    const file = path.join(PREVIEW_DIR, `${theme.label}.gif`);
    if (fs.existsSync(file)) await putFile(driveId, previewFolder, `${theme.label}.gif`, fs.readFileSync(file), "image/gif");
  }
  // 정리: 지난 버전 데이터 폴더, 지금 없는 테마의 미리보기
  for (const f of await listChildren(driveId, top)) {
    if (f.mimeType.endsWith("folder") && /^v\d+ 데이터$/.test(f.name) && f.name !== DRIVE_DATA_FOLDER) await trash(f);
  }
  const previews = new Set(GIF_THEMES.map(([, t]) => `${t.label}.gif`));
  for (const f of await listChildren(driveId, previewFolder)) if (!previews.has(f.name)) await trash(f);
}

async function check() {
  const driveId = await sharedDriveId(SCOPE);
  const top = await findChild(driveId, driveId, DRIVE_FOLDER, { folder: true, scope: SCOPE });
  if (!top) return console.log(`「${DRIVE_FOLDER}」 폴더가 아직 없어요`);
  const list = (id) => listChildren(driveId, id);
  console.log(`📁 ${DRIVE_FOLDER}`);
  for (const f of await list(top.id)) {
    const folder = f.mimeType.endsWith("folder");
    console.log(`  ${folder ? "📁" : "📄"} ${f.name}${folder ? "" : ` (${(Number(f.size) / 1024).toFixed(0)}KB)`}`);
    if (folder) for (const c of await list(f.id)) console.log(`     📄 ${c.name} (${(Number(c.size) / 1024).toFixed(0)}KB)`);
  }
}

const cmd = process.argv[2];
const run = { build, upload, check }[cmd];
if (!run) {
  console.log("사용법: node scripts/welcome-gif-packs.js <build|upload|check>");
  process.exit(1);
}
run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("실패:", err.message);
    process.exit(1);
  });
