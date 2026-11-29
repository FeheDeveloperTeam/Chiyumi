// 디스코드 계정 ↔ maishift 계정 연결 — 연동된 구글 시트(「치유미 데이터」)의 「maishift연결」 탭.
//
//  「maishift연결」 디스코드ID | 디스코드 이름 | maishift 핸들 | 연결 일시 | maishift 플레이어ID
//      연결은 fehe.dev가 maishift 로그인(OAuth)으로 본인을 확인한 뒤 적는다(fdt-homepage api/_lib/maishiftLink.js, 같은 탭·컬럼).
//      봇은 읽기와 「연결 해제」(줄 삭제)만 한다. 기록 자체는 저장하지 않고 볼 때마다 maishift API에서 받는다(maishift.js 5분 캐시).
// 봇의 15분 주기 시트 백업(googleSheets.js)은 자기 탭만 덮어쓰므로 이 탭은 건드리지 않는다.
const { readSheetTab, sheetsRequest } = require("./premium");

const TAB = "maishift연결";
const CACHE_MS = 60_000;

// 버튼을 누르자마자 연결 여부를 알아야 해서 메모리에 둔다(봇 시작 때와 1분마다, 「연결했어요」를 누르면 바로 다시 읽음).
let links = new Map(); // userId → { name, handle, playerId, rowNumber }
let loadedAt = 0;

async function loadLinks(force = false) {
  if (!force && Date.now() - loadedAt < CACHE_MS) return links;
  const rows = await readSheetTab(TAB); // 탭이 아직 없으면 빈 목록(탭은 fehe.dev가 첫 연결 때 만든다)
  const next = new Map();
  rows.forEach((row, i) => {
    const userId = String(row[0] || "").trim();
    const handle = String(row[2] || "").trim();
    if (userId && handle) next.set(userId, { name: row[1] || "", handle, playerId: row[4] || "", rowNumber: i + 2 });
  });
  links = next;
  loadedAt = Date.now();
  return links;
}

const getLinkedHandle = (userId) => links.get(userId)?.handle ?? null;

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

module.exports = { loadLinks, getLinkedHandle, removeLink };
