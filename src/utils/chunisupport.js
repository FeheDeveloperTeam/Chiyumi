// 츄니즘 전적: ChuniSupport(chunisupport.net, 개인이 무료로 운영하는 CHUNITHM 인터내셔널판 팬 서비스) 공개 API.
//   API 문서: https://docs.chunisupport.net/api/ (저장소 chunisupport/chunisupport-api docs/API.md)
//   - 모든 요청에 Authorization: Bearer <.env CHUNISUPPORT_API_TOKEN>(read 권한).
//   - 이용 한도: 일반 계정 토큰은 15분에 150회. 무거운 조회는 1명당 동시 2개까지(넘으면 429).
//   - 약관 5조: 무료·비영리 용도만(유료 기능·광고 붙은 서비스·데이터 판매 금지), 레이트 제한·공개 범위를 지키고,
//     받은 유저 데이터는 이 기능(전적검색)을 위해서만 쓴다. 비공개 유저는 404가 돌아온다.
//   - 기록은 유저가 CHUNITHM-NET에서 ChuniSupport 북마클릿으로 올린 것이다(치유미는 SEGA 사이트에 접속하지 않음).
const BASE = "https://api.chunisupport.net/v1";
const SITE = "https://chunisupport.net";
const TIMEOUT_MS = 20_000;
const RATING_CACHE_MS = 5 * 60_000; // 레이팅 대상곡(가벼움)
const PLAYER_CACHE_MS = 30 * 60_000; // 플레이어 정보는 전체 기록(수 MB)과 같이 와서 오래 둔다
const USER_AGENT = "ChiyumiDiscordBot (+https://www.fehe.dev/DiscordBot/Chiyumi)";

const isChunisupportConfigured = () => Boolean(process.env.CHUNISUPPORT_API_TOKEN);

class ChunisupportError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

// 요청을 한 줄로 세워 동시에 하나씩만 보낸다(무거운 조회 동시 실행 제한 대비).
let queue = Promise.resolve();
function csFetch(path) {
  const run = queue.then(async () => {
    let res;
    try {
      res = await fetch(`${BASE}${path}`, {
        headers: { Authorization: `Bearer ${process.env.CHUNISUPPORT_API_TOKEN ?? ""}`, "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ChunisupportError("ChuniSupport에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", "STATS-003");
    }
    let body = null;
    try {
      body = await res.json();
    } catch {}
    if (res.ok && body) return body;
    const code = body?.error?.code ?? body?.code;
    if (res.status === 404) {
      throw new ChunisupportError("ChuniSupport에서 그 유저를 찾지 못했어요. 유저명을 확인하거나, 프로필이 비공개면 공개로 바꿔 주세요.", "STATS-012");
    }
    if (res.status === 429) throw new ChunisupportError("ChuniSupport 조회가 잠시 많아요. 1분 뒤에 다시 시도해 주세요.", "STATS-008");
    if (res.status === 503) throw new ChunisupportError("ChuniSupport가 점검 중이에요. 잠시 후 다시 시도해 주세요.", "STATS-003");
    console.error("[ChuniSupport]", res.status, code ?? "", path.split("?")[0]);
    throw new ChunisupportError("ChuniSupport에서 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", "STATS-003");
  });
  queue = run.catch(() => undefined);
  return run;
}

const ratingCache = new Map(); // username → { at, data }
const playerCache = new Map(); // username → { at, data }

function remember(cache, key, data) {
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
}

// 플레이어 정보만: 전체 기록 API는 모든 보면을 같이 줘서 무겁다 → player만 남기고 버린다.
async function getPlayerInfo(username, force) {
  const hit = playerCache.get(username);
  if (!force && hit && Date.now() - hit.at < PLAYER_CACHE_MS) return hit.data;
  const body = await csFetch(`/users/${encodeURIComponent(username)}`);
  const data = { player: body.player ?? null, updatedAt: body.updated_at ?? null };
  remember(playerCache, username, data);
  return data;
}

// 레이팅과 대상곡(베스트 30·신곡 20)
async function getRatingFrames(username, force) {
  const hit = ratingCache.get(username);
  if (!force && hit && Date.now() - hit.at < RATING_CACHE_MS) return hit.data;
  const data = await csFetch(`/users/${encodeURIComponent(username)}/rating`);
  remember(ratingCache, username, data);
  return data;
}

async function getPlayer(username, { force = false } = {}) {
  const rating = await getRatingFrames(username, force);
  const info = await getPlayerInfo(username, force);
  if (!info.player) {
    throw new ChunisupportError("그 ChuniSupport 계정에는 아직 CHUNITHM 기록이 올라와 있지 않아요. 북마클릿으로 기록을 한 번 올려 주세요.", "STATS-012");
  }
  return { rating, player: info.player };
}

// 유저명(5~50자, 소문자·숫자·밑줄) 또는 프로필 주소(chunisupport.net/users/유저명)를 받는다.
function parseUsername(input) {
  const text = String(input || "").trim();
  const fromUrl = text.match(/chunisupport\.net\/users\/([^/?#\s]+)/i);
  const name = (fromUrl ? decodeURIComponent(fromUrl[1]) : text).replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{5,50}$/.test(name) && /[a-z0-9]/.test(name) ? name : null;
}

const profileUrl = (username) => `${SITE}/users/${encodeURIComponent(username)}`;
const GUIDE_URL = "https://docs.chunisupport.net/help/data-registration/";

module.exports = { ChunisupportError, isChunisupportConfigured, getPlayer, getRatingFrames, parseUsername, profileUrl, GUIDE_URL, SITE };
