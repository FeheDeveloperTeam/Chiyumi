// 마이마이 DX 전적: maishift(maimai.shiftpsh.com) 공식 API — https://maimai.shiftpsh.com/developers
//   - 모든 요청에 X-API-Key 헤더(.env MAISHIFT_API_KEY). 키를 주소에 넣으면 거부된다.
//   - 이용 한도: 앱당 120단위, 초당 2단위씩 다시 찬다. 프로필 5단위, 기록 10단위. 429면 Retry-After를 따른다.
//   - 개발자 약관: maishift 출처와 SEGA와 무관한 비공식 기능임을 표시, 상업 목적 금지, 재킷·아이콘은 API가 준 주소로만,
//     플레이어 데이터는 등록한 용도로만 쓰고 연결을 끊으면 지운다(치유미는 핸들만 저장한다).
//   - 프로필·기록은 플레이어가 maishift 프로필을 공개한 경우에만 읽힌다(아니면 403 not_public).
const crypto = require("crypto");

const BASE = "https://maimai.shiftpsh.com/api/v1";
const SITE = "https://maimai.shiftpsh.com";
const REGION = "intl"; // 한국 기계는 인터내셔널판
const TIMEOUT_MS = 15_000;
const CACHE_MS = 5 * 60_000;
const USER_AGENT = "ChiyumiDiscordBot (+https://www.fehe.dev/DiscordBot/Chiyumi)";

const isMaishiftConfigured = () => Boolean(process.env.MAISHIFT_API_KEY && process.env.MAISHIFT_LINK_SECRET);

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
    if (code === "not_found") {
      throw new MaishiftError("maishift에서 연결한 계정을 찾지 못했어요. 핸들을 바꿨거나 인터내셔널판 기록이 없으면 연결을 해제하고 다시 연결해 주세요.", "STATS-009");
    }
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

// 「maishift로 연결」 링크: fehe.dev가 maishift 로그인(OAuth)으로 본인을 확인하고 시트 「maishift연결」에 적는다
// (fdt-homepage api/_lib/maishiftLink.js). 디스코드 유저 ID·이름을 MAISHIFT_LINK_SECRET으로 서명해 15분 동안만 쓰게 한다.
const LINK_BASE = "https://www.fehe.dev/api/guild?resource=maishift-login&t=";
const LINK_TTL_MS = 15 * 60_000;

function makeLinkUrl(user) {
  const data = Buffer.from(JSON.stringify({ u: user.id, n: String(user.name || "").slice(0, 40), e: Date.now() + LINK_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", process.env.MAISHIFT_LINK_SECRET).update(data).digest("base64url");
  return `${LINK_BASE}${data}.${sig}`;
}

const profileUrl = (handle) => `${SITE}/profile/${encodeURIComponent(handle)}`;
const GUIDE_URL = `${SITE}/guide`;

module.exports = { MaishiftError, isMaishiftConfigured, getPlayer, makeLinkUrl, profileUrl, GUIDE_URL, SITE };
