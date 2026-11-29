// 마이마이 DX 전적: maishift(maimai.shiftpsh.com) 공식 API — https://maimai.shiftpsh.com/developers
//   - 모든 요청에 X-API-Key 헤더(.env MAISHIFT_API_KEY). 키를 주소에 넣으면 거부된다.
//   - 이용 한도: 앱당 120단위, 초당 2단위씩 다시 찬다. 프로필 5단위, 기록 10단위. 429면 Retry-After를 따른다.
//   - 개발자 약관: maishift 출처와 SEGA와 무관한 비공식 기능임을 표시, 상업 목적 금지, 재킷·아이콘은 API가 준 주소로만,
//     플레이어 데이터는 등록한 용도로만 쓰고 연결을 끊으면 지운다(치유미는 핸들만 저장한다).
//   - 프로필·기록은 플레이어가 maishift 프로필을 공개한 경우에만 읽힌다(아니면 403 not_public).
const BASE = "https://maimai.shiftpsh.com/api/v1";
const SITE = "https://maimai.shiftpsh.com";
const REGION = "intl"; // 한국 기계는 인터내셔널판
const TIMEOUT_MS = 15_000;
const CACHE_MS = 5 * 60_000;
const USER_AGENT = "ChiyumiDiscordBot (+https://www.fehe.dev/DiscordBot/Chiyumi)";

const isMaishiftConfigured = () => Boolean(process.env.MAISHIFT_API_KEY);

// 사용자에게 보여 줄 수 있는 오류. code는 오류 코드 안내(STATS-0xx)에 쓴다.
class MaishiftError extends Error {
  constructor(message, code, retryAfter) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

// 요청을 한 줄로 세우고, 남은 한도가 모자라면 잠깐 기다린다(5초 넘게 기다려야 하면 바로 "잠시 후" 안내).
let queue = Promise.resolve();
let budget = null; // { units, at }
const REFILL_PER_SEC = 2;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function waitFor(cost) {
  if (!budget) return 0;
  const now = Math.min(120, budget.units + ((Date.now() - budget.at) / 1000) * REFILL_PER_SEC);
  return now >= cost ? 0 : Math.ceil(((cost - now) / REFILL_PER_SEC) * 1000);
}

function msFetch(path, cost) {
  const run = queue.then(async () => {
    const wait = waitFor(cost);
    if (wait > 5000) throw new MaishiftError("maishift 조회가 잠시 많아요. 1분 뒤에 다시 시도해 주세요.", "STATS-008", Math.ceil(wait / 1000));
    if (wait > 0) await sleep(wait);

    let res;
    try {
      res = await fetch(`${BASE}${path}`, {
        headers: { "X-API-Key": process.env.MAISHIFT_API_KEY ?? "", "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new MaishiftError("maishift에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.", "STATS-003");
    }
    const left = Number(res.headers.get("x-ratelimit-remaining"));
    if (res.headers.get("x-ratelimit-remaining") !== null && Number.isFinite(left)) budget = { units: left, at: Date.now() };

    let body = null;
    try {
      body = await res.json();
    } catch {}
    if (res.ok && body) return body;

    const code = body?.error?.code;
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after")) || 60;
      throw new MaishiftError(`maishift 조회가 잠시 많아요. ${after}초 뒤에 다시 시도해 주세요.`, "STATS-008", after);
    }
    if (code === "not_found") throw new MaishiftError("maishift에서 그 핸들을 찾지 못했어요.", "STATS-009");
    if (code === "not_public") throw new MaishiftError("maishift 프로필이 비공개예요. maishift 설정에서 프로필을 공개로 바꿔 주세요.", "STATS-010");
    console.error("[maishift]", res.status, code ?? "", path.split("?")[0]);
    throw new MaishiftError("maishift에서 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", "STATS-003");
  });
  queue = run.catch(() => undefined);
  return run;
}

// 핸들 하나의 프로필 + 기록. 5분 동안 캐시한다(force면 새로 받음).
const cache = new Map(); // handle → { at, data }

async function getPlayer(handle, { force = false } = {}) {
  const key = handle.toLowerCase();
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const h = encodeURIComponent(handle);
  const profile = await msFetch(`/profiles/${h}?region=${REGION}`, 5);
  const records = await msFetch(`/profiles/${h}/records?region=${REGION}`, 10);
  const data = { profile, records, fetchedAt: Date.now() };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return data;
}

// 연결할 때 핸들이 있고 공개인지만 확인한다(5단위).
async function checkHandle(handle) {
  return msFetch(`/profiles/${encodeURIComponent(handle)}?region=${REGION}`, 5);
}

// 「handle」, 「@handle」, 또는 프로필 주소(…/profile/handle/…)를 받는다. 형식이 틀리면 null.
function parseHandle(input) {
  const text = String(input || "").trim();
  // 주소는 /profile/핸들, /ko@intl/profile/핸들, /en/profile/핸들 모두 받는다.
  const fromUrl = text.match(/shiftpsh\.com\/(?:[a-z]{2}(?:@[a-z]+)?\/)?profile\/([^/?#\s]+)/i);
  const handle = (fromUrl ? decodeURIComponent(fromUrl[1]) : text).replace(/^@/, "");
  return /^[A-Za-z0-9_.:-]{1,32}$/.test(handle) ? handle : null;
}

const profileUrl = (handle) => `${SITE}/profile/${encodeURIComponent(handle)}`;
const GUIDE_URL = `${SITE}/guide`;

module.exports = { MaishiftError, isMaishiftConfigured, getPlayer, checkHandle, parseHandle, profileUrl, GUIDE_URL, SITE };
