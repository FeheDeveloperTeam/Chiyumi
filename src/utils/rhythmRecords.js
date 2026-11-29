// 마이마이 DX·츄니즘 기록(치유미에 직접 올린 것): 연동된 구글 시트 「리듬게임기록」 탭을 읽는다.
// 기록은 fehe.dev(/DiscordBot/Chiyumi/rhythm) 북마클릿이 maimai DX NET·CHUNITHM-NET에서 읽어 올리고,
// fdt-homepage api/_lib/rhythmRecords.js가 정리해 적는다. 탭 이름·컬럼 순서를 바꿀 때는 두 저장소를 함께 고친다.
//
//  「리듬게임기록」 디스코드ID | 디스코드 이름 | 게임 | 플레이어 이름 | 레이팅 | 단 | 클래스 | 공개 | 기록한 보면 수 | 올린 일시 | 데이터(JSON)
//      데이터(JSON): { player: { name, rating, computed, dan, cls }, chartCount, best: [...], recent: [...] }
//      곡 하나: t 곡명, a 아티스트, ty dx|std, d 난이도, lv 레벨, c 보면 상수, ce 상수 추정, s 점수(달성률), g 랭크,
//               l 램프(마이마이 FC/AP, 츄니즘 FC/AJ), cl 츄니즘 클리어 램프, r 레이트, n 신곡 대상, at 플레이 시각(ms)
const { readSheetTab } = require("./premium");

const RHYTHM_TAB = "리듬게임기록";
const UPLOAD_GUIDE_URL = "https://www.fehe.dev/DiscordBot/Chiyumi/rhythm";
const CACHE_MS = 60_000;

let cache = null; // { at, rows }

async function loadRows() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rows;
  const rows = await readSheetTab(RHYTHM_TAB);
  cache = { at: Date.now(), rows };
  return rows;
}

// 올린 일시는 KST 「2026-11-30 21:05:00」 문자열이다.
function parseKst(text) {
  const m = String(text || "").match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}+09:00`) || null;
}

// 없으면 null. viewerId가 본인이 아니고 비공개면 { hidden: true }.
async function getRhythmRecord(userId, game, viewerId) {
  const rows = await loadRows();
  const row = rows.find((r) => String(r[0] || "").trim() === userId && String(r[2] || "").trim() === game);
  if (!row) return null;
  const isPublic = String(row[7] || "").trim() !== "비공개";
  if (!isPublic && userId !== viewerId) return { hidden: true };
  let data = null;
  try {
    data = JSON.parse(row[10] || "null");
  } catch {}
  if (!data) return null;
  return {
    userId,
    discordName: String(row[1] || ""),
    game,
    public: isPublic,
    uploadedAt: parseKst(row[9]),
    data,
  };
}

// 업로드 직후 바로 보이게, 본인이 다시 볼 때는 캐시를 비운다.
function clearRhythmCache() {
  cache = null;
}

module.exports = { getRhythmRecord, clearRhythmCache, UPLOAD_GUIDE_URL };
