// 디스코드 계정 ↔ maishift 핸들 연결 — 연동된 구글 시트(「치유미 데이터」)의 「maishift연결」 탭.
//
//  「maishift연결」 디스코드ID | 디스코드 이름 | maishift 핸들 | 연결 일시
//      /전적검색 → 아케이드 게임 → 마이마이 DX에서 핸들을 넣으면 한 줄 생기고, 「연결 해제」로 지운다.
//      기록 자체는 저장하지 않고 볼 때마다 maishift API에서 받는다(maimai.js 5분 캐시).
// 봇의 15분 주기 시트 백업(googleSheets.js)은 자기 탭만 덮어쓰므로 이 탭은 건드리지 않는다.
const { readSheetTab, sheetsRequest, rangeOf } = require("./premium");

const TAB = "maishift연결";
const HEADER = ["디스코드ID", "디스코드 이름", "maishift 핸들", "연결 일시"];
const CACHE_MS = 60_000;

const nowKstText = () => new Date(Date.now() + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);

let ensured = false;
async function ensureTab() {
  if (ensured) return;
  const meta = await sheetsRequest("?fields=sheets.properties(title,sheetId)");
  if (!meta.sheets.some((s) => s.properties.title === TAB)) {
    const created = await sheetsRequest(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title: TAB } } }] }),
    });
    // 디스코드 ID(18~19자리)가 지수 표기로 깨지지 않게 A열을 텍스트로 둔다.
    const sheetId = created.replies?.[0]?.addSheet?.properties?.sheetId;
    if (sheetId != null) {
      await sheetsRequest(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({
          requests: [{
            repeatCell: {
              range: { sheetId, startColumnIndex: 0, endColumnIndex: 1 },
              cell: { userEnteredFormat: { numberFormat: { type: "TEXT" } } },
              fields: "userEnteredFormat.numberFormat",
            },
          }],
        }),
      });
    }
  }
  const first = await sheetsRequest(`/values/${rangeOf(TAB, "A1:D1")}`);
  if (!first.values?.[0]?.length) {
    await sheetsRequest(`/values/${rangeOf(TAB, "A1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [HEADER] }) });
  }
  ensured = true;
}

// 버튼을 누르자마자 입력 창을 띄울지 정해야 해서 연결 목록을 메모리에 둔다(봇 시작 때와 1분마다 다시 읽음).
let links = new Map(); // userId → { name, handle, rowNumber }
let loadedAt = 0;

async function loadLinks(force = false) {
  if (!force && Date.now() - loadedAt < CACHE_MS) return links;
  await ensureTab();
  const rows = await readSheetTab(TAB);
  const next = new Map();
  rows.forEach((row, i) => {
    const userId = String(row[0] || "").trim();
    const handle = String(row[2] || "").trim();
    if (userId && handle) next.set(userId, { name: row[1] || "", handle, rowNumber: i + 2 });
  });
  links = next;
  loadedAt = Date.now();
  return links;
}

const getLinkedHandle = (userId) => links.get(userId)?.handle ?? null;

async function saveLink(user, handle) {
  await loadLinks(true);
  const current = links.get(user.id);
  const values = [[user.id, user.name, handle, nowKstText()]];
  if (current) {
    await sheetsRequest(`/values/${rangeOf(TAB, `A${current.rowNumber}:D${current.rowNumber}`)}?valueInputOption=RAW`, {
      method: "PUT",
      body: JSON.stringify({ values }),
    });
  } else {
    await sheetsRequest(`/values/${rangeOf(TAB, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
      method: "POST",
      body: JSON.stringify({ values }),
    });
  }
  await loadLinks(true);
}

async function removeLink(userId) {
  await loadLinks(true);
  const current = links.get(userId);
  if (!current) return false;
  const meta = await sheetsRequest("?fields=sheets.properties(title,sheetId)");
  const sheetId = meta.sheets.find((s) => s.properties.title === TAB)?.properties.sheetId;
  await sheetsRequest(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: current.rowNumber - 1, endIndex: current.rowNumber } } }],
    }),
  });
  await loadLinks(true);
  return true;
}

module.exports = { loadLinks, getLinkedHandle, saveLink, removeLink };
