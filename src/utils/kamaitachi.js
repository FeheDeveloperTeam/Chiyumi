// 마이마이 DX·츄니즘 전적: Kamaitachi(kamai.tachi.ac, 커뮤니티가 운영하는 무료 리듬게임 기록 사이트)의 공개 API.
// SEGA는 공식 API가 없어서, 유저가 maimai DX NET·CHUNITHM-NET 기록을 Kamaitachi에 올려 두면 그걸 읽는다.
// 공개 기록 조회는 키가 없어도 되고, KAMAITACHI_API_KEY가 있으면 Bearer로 같이 보낸다(Kamaitachi 쪽 이용 통계용).
// API 규칙: 분당 500회 제한, 남용하면 차단. 검색 한 번에 4번 부르고 게임 설정은 하루 동안 캐시한다.
const KT_BASE = "https://kamai.tachi.ac/api/v1";
const KT_SITE = "https://kamai.tachi.ac";
const FETCH_TIMEOUT_MS = 15_000;
const CONFIG_TTL_MS = 24 * 60 * 60 * 1000;

async function ktFetch(pathname) {
  const headers = { "User-Agent": "ChiyumiDiscordBot" };
  if (process.env.KAMAITACHI_API_KEY) headers.Authorization = `Bearer ${process.env.KAMAITACHI_API_KEY}`;

  const response = await fetch(`${KT_BASE}${pathname}`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  let json = null;
  try {
    json = await response.json();
  } catch {}

  if (!response.ok || !json?.success) {
    const error = new Error(`Kamaitachi API error: ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return json.body;
}

// 닉네임(대소문자 무시) 또는 숫자 ID로 유저를 찾는다. 없으면 null.
async function getKtUser(name) {
  try {
    return await ktFetch(`/users/${encodeURIComponent(name)}`);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

// 이 게임 기록이 하나도 없으면 null
async function getKtGameProfile(userId, game) {
  try {
    return await ktFetch(`/users/${userId}/games/${game}`);
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

// 레이팅 순 상위 100개 개인 최고 기록 { pbs, songs, charts }
function getKtBestPbs(userId, game) {
  return ktFetch(`/users/${userId}/games/${game}/pbs/best`);
}

// 최근 기록 100개 { scores, songs, charts }
function getKtRecentScores(userId, game) {
  return ktFetch(`/users/${userId}/games/${game}/scores/recent`);
}

// 단·컬러 이름, 난이도 줄임말, 판정 순서, 버전 이름 (실패하면 빈 값 → 화면은 ID 그대로 보여 준다)
const configCache = new Map(); // game → { at, value }
async function getKtGameConfig(game) {
  const cached = configCache.get(game);
  if (cached && Date.now() - cached.at < CONFIG_TTL_MS) return cached.value;

  try {
    const { config } = await ktFetch(`/games/${game}`);
    const classes = {};
    for (const [key, def] of Object.entries(config.classes ?? {})) {
      classes[key] = new Map((def.values ?? []).map((v) => [v.id, v.display ?? v.id]));
    }
    const value = {
      classes,
      diffShort: config.difficulties?.formatShort ?? {},
      judgements: config.orderedJudgements ?? [],
      versions: config.versions ?? {},
    };
    configCache.set(game, { at: Date.now(), value });
    return value;
  } catch (error) {
    console.error("[Kamaitachi 게임 설정]", error.status ?? "", error.message);
    return cached?.value ?? { classes: {}, diffShort: {}, judgements: [], versions: {} };
  }
}

const ktProfileUrl = (username, game) => `${KT_SITE}/u/${encodeURIComponent(username)}/games/${game}`;
// 프로필 사진 주소는 CDN으로 302 리다이렉트된다. 디스코드 미리보기가 리다이렉트를 안 따라갈 수 있어서 최종 주소를 직접 받는다.
async function getKtPfpUrl(userId) {
  try {
    const response = await fetch(`${KT_BASE}/users/${userId}/pfp`, {
      redirect: "manual",
      headers: { "User-Agent": "ChiyumiDiscordBot" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const location = response.headers.get("location");
    return location && location.startsWith("https://") ? location : null;
  } catch {
    return null;
  }
}

module.exports = {
  KT_SITE,
  getKtUser,
  getKtGameProfile,
  getKtBestPbs,
  getKtRecentScores,
  getKtGameConfig,
  ktProfileUrl,
  getKtPfpUrl,
};
