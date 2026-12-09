// 유료 서비스: 서버별 봇 프로필 커스텀(이름·프로필 사진·배너·소개글), 입퇴장 카드 GIF 템플릿(움직이는 카드 6가지, 기본 테마 4가지는 무료).
// 데이터는 연동된 구글 시트(GOOGLE_SHEET_ID)에 두고, fehe.dev(fdt-homepage api/_lib/premiumSheets.js)와 같은 탭·컬럼을 쓴다.
// 탭 이름이나 컬럼 순서를 바꿀 때는 두 저장소를 함께 고친다.
//
//  「유료이용권」 서버ID | 서버이름 | 상품 | 시작일 | 만료일 | 메모
//      운영자가 시트에 직접 적거나 fehe.dev 개발자 관리자 화면(유료 이용권)에서 준다. 상품: 「봇프로필」(빈 칸도 봇프로필) · 「입퇴장카드」.
//      같은 서버라도 상품마다 따로 센다.
//      만료일 당일(KST)까지 쓸 수 있고, 같은 서버에 행이 여러 개면 가장 늦은 만료일을 쓴다.
//  「봇프로필」 서버ID | 서버이름 | 별명 | 소개글 | 프로필 사진 | 배너 | 상태 | 마지막 변경자ID | 마지막 변경 일시
//      fehe.dev 설정 화면이 적용할 때 적는다. 상태가 「적용중」인데 이용권이 끝났으면
//      checkExpiredProfiles가 봇 프로필을 기본으로 되돌리고 상태를 「만료로 해제」로 바꾼다.
// 봇의 15분 주기 시트 백업(googleSheets.js)은 자기 탭만 덮어쓰므로 이 두 탭은 건드리지 않는다.
const { JWT } = require("google-auth-library");
const { Routes } = require("discord.js");

const SUBSCRIPTION_TAB = "유료이용권";
const PROFILE_TAB = "봇프로필";
const PRODUCTS = { botProfile: "봇프로필", welcomeCard: "입퇴장카드" };
const PRODUCT_NAME = PRODUCTS.botProfile;
const productOf = (value) => String(value || "").trim() || PRODUCT_NAME;
const SHEETS_API_BASE = "https://sheets.googleapis.com/v4/spreadsheets";
const SETTINGS_URL = (guildId) => `https://www.fehe.dev/DiscordBot/Chiyumi/servers/${guildId}/profile`;

let authClient = null;
function getAuthClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!email || !key || !process.env.GOOGLE_SHEET_ID) return null;
  if (!authClient) {
    authClient = new JWT({ email, key: key.replace(/\\n/g, "\n"), scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  }
  return authClient;
}

async function sheetsRequest(path, options = {}) {
  const client = getAuthClient();
  if (!client) throw new Error("구글 시트 환경변수가 없습니다");
  const { token } = await client.getAccessToken();
  const res = await fetch(`${SHEETS_API_BASE}/${process.env.GOOGLE_SHEET_ID}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...options.headers },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Sheets API ${res.status}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

const rangeOf = (title, a1) => encodeURIComponent(`'${title}'!${a1}`);

// 탭이 아직 없으면(설정 화면을 한 번도 안 열었으면) 빈 목록으로 본다. 탭은 fehe.dev 쪽이 처음 열 때 만든다.
async function readTab(title) {
  try {
    const data = await sheetsRequest(`/values/${rangeOf(title, "A1:Z5000")}`);
    return (data.values || []).slice(1);
  } catch (err) {
    if (String(err.message).includes("Unable to parse range")) return [];
    throw err;
  }
}

function parseSheetDate(value) {
  const m = String(value || "").match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
}

const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const nowKstText = () => new Date(Date.now() + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

// 만료일 칸에 「영구」(또는 무기한·permanent)라고 적으면 기간 없는 이용권이다(개발자 관리자 화면에서 줄 수 있음).
const isPermanentText = (value) => /^\s*(영구|무기한|permanent)\s*$/i.test(String(value || ""));

function subscriptionsFromRows(rows, product = PRODUCT_NAME) {
  const today = todayKst();
  const best = new Map();
  for (const row of rows) {
    const guildId = String(row[0] || "").trim();
    if (!guildId || productOf(row[2]) !== product) continue;
    const startDate = parseSheetDate(row[3]);
    if (startDate && startDate > today) continue;
    const permanent = isPermanentText(row[4]);
    const endDate = permanent ? null : parseSheetDate(row[4]);
    if (!permanent && !endDate) continue;
    const prev = best.get(guildId);
    if (prev?.permanent) continue;
    if (!prev || permanent || endDate > prev.endDate) best.set(guildId, { permanent, startDate, endDate });
  }
  const result = new Map();
  for (const [guildId, sub] of best) {
    if (sub.permanent) {
      result.set(guildId, { ...sub, daysLeft: null, active: true });
      continue;
    }
    const daysLeft = daysBetween(today, sub.endDate);
    result.set(guildId, { ...sub, daysLeft, active: daysLeft >= 0 });
  }
  return result;
}

async function getSubscription(guildId, product = PRODUCT_NAME) {
  const subs = subscriptionsFromRows(await readTab(SUBSCRIPTION_TAB), product);
  return subs.get(guildId) ?? { active: false, permanent: false, endDate: null, daysLeft: null };
}

// 입퇴장 카드 GIF 템플릿을 쓸 수 있는지(입퇴장 알림마다 시트를 읽지 않게 서버별로 5분 기억).
// 시트를 못 읽으면 이전 값을 쓰고, 한 번도 못 읽었으면 막지 않는다(장애 때 이용 중인 서버의 카드가 바뀌지 않게).
const passCache = new Map();
const PASS_TTL = 5 * 60_000;
async function hasWelcomeCardPass(guildId) {
  const hit = passCache.get(guildId);
  if (hit && Date.now() - hit.at < PASS_TTL) return hit.active;
  if (!getAuthClient()) return false;
  try {
    const sub = await getSubscription(guildId, PRODUCTS.welcomeCard);
    passCache.set(guildId, { active: sub.active, sub, at: Date.now() });
    return sub.active;
  } catch (err) {
    console.error(`[입퇴장 카드] ${guildId} 이용권 조회 실패:`, err.message);
    return hit ? hit.active : true;
  }
}

// /입퇴장 첫 화면용: 이용권 정보(이용 중·만료일)를 5분 기억과 함께 돌려준다. 시트가 없거나 2.5초 안에 못 읽으면 null
// (버튼을 누를 때마다 화면을 다시 그리므로 디스코드 응답 제한 3초를 넘기지 않게 기다리는 시간을 자른다)
async function getWelcomeCardPassInfo(guildId) {
  const hit = passCache.get(guildId);
  if (hit?.sub && Date.now() - hit.at < PASS_TTL) return hit.sub;
  if (!getAuthClient()) return null;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 2500));
  const load = getSubscription(guildId, PRODUCTS.welcomeCard)
    .then((sub) => {
      passCache.set(guildId, { active: sub.active, sub, at: Date.now() });
      return sub;
    })
    .catch((err) => {
      console.error(`[입퇴장 카드] ${guildId} 이용권 조회 실패:`, err.message);
      return hit?.sub ?? null;
    });
  return Promise.race([load, timeout]);
}
// 설정 화면용: 시트를 새로 읽어 이용권 정보를 돌려주고 기억도 갱신한다(못 읽으면 오류를 던짐)
async function checkWelcomeCardPass(guildId) {
  const subscription = await getSubscription(guildId, PRODUCTS.welcomeCard);
  passCache.set(guildId, { active: subscription.active, sub: subscription, at: Date.now() });
  return subscription;
}

// 이용권이 끝난 서버의 커스텀 프로필을 기본으로 되돌린다. ready.js가 주기적으로 부른다.
async function checkExpiredProfiles(client) {
  if (!getAuthClient()) return;
  const [subRows, profileRows] = await Promise.all([readTab(SUBSCRIPTION_TAB), readTab(PROFILE_TAB)]);
  if (profileRows.length === 0) return;
  const subs = subscriptionsFromRows(subRows);

  for (let i = 0; i < profileRows.length; i++) {
    const row = profileRows[i];
    const guildId = String(row[0] || "").trim();
    if (!guildId || row[6] !== "적용중" || subs.get(guildId)?.active) continue;

    let status = "만료로 해제";
    if (client.guilds.cache.has(guildId)) {
      try {
        // 실제로 바뀌어 있는 항목만 되돌린다. 사진·배너는 디스코드가 변경 횟수를 제한해서(AVATAR_RATE_LIMIT)
        // 바꾸지 않은 항목까지 보내면 그 제한에 걸려 전체가 실패할 수 있다. 소개글은 API로 읽을 수 없어 시트 기록으로 판단한다.
        const member = await client.rest.get(Routes.guildMember(guildId, client.user.id));
        const body = {};
        if (member.nick) body.nick = null;
        if (member.avatar) body.avatar = null;
        if (member.banner) body.banner = null;
        if (row[3] || Object.keys(body).length === 0) body.bio = null;
        await client.rest.patch(Routes.guildMember(guildId, "@me"), { body });
      } catch (err) {
        console.error(`[봇프로필] ${guildId} 만료 해제 실패:`, err.message);
        continue; // 다음 확인 때 다시 시도
      }
    } else {
      status = "만료로 해제(봇 없음)";
    }

    const rowNumber = i + 2;
    const values = [[guildId, row[1] || "", "", "", "", "", status, "bot", nowKstText()]];
    await sheetsRequest(`/values/${rangeOf(PROFILE_TAB, `A${rowNumber}:I${rowNumber}`)}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values }),
    }).catch((err) => console.error(`[봇프로필] ${guildId} 시트 기록 실패:`, err.message));
    console.log(`[봇프로필] ${guildId} 이용권 만료 → 기본 프로필로 되돌림`);
  }
}

// 유료 이용권 신청은 치유미 서포트 디스코드 서버에서 받는다(메일 help@fehe.dev도 그대로 받음)
const PREMIUM_APPLY_URL = "https://discord.gg/fKR7RbfdmF";
const PREMIUM_APPLY_LINK = `[치유미 서포트 서버](${PREMIUM_APPLY_URL})`;

module.exports = {
  PREMIUM_APPLY_URL,
  PREMIUM_APPLY_LINK,
  getSubscription,
  hasWelcomeCardPass,
  checkWelcomeCardPass,
  getWelcomeCardPassInfo,
  PRODUCTS,
  checkExpiredProfiles,
  SETTINGS_URL,
  isPremiumConfigured: () => Boolean(getAuthClient()),
  // 같은 시트의 다른 탭(maishift연결)을 읽고 쓸 때 쓴다
  readSheetTab: readTab,
  sheetsRequest,
  rangeOf,
};
