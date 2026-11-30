// 디스코드 계정 ↔ 아케이드 기록 사이트 계정 연결 — 연동된 구글 시트(「치유미 데이터」)에 게임마다 탭 하나.
//
//  「maishift연결」     디스코드ID | 디스코드 이름 | maishift 핸들 | 연결 일시 | maishift 플레이어ID
//      fehe.dev가 maishift 로그인(OAuth)으로 본인을 확인한 뒤 적는다(fdt-homepage api/_lib/maishiftLink.js, 같은 탭·컬럼).
//  「ChuniSupport연결」 디스코드ID | 디스코드 이름 | ChuniSupport 유저명 | 연결 일시
//      봇이 /전적검색 → 아케이드 게임 → 츄니즘의 유저명 입력 창에서 적는다(ChuniSupport는 본인 확인 수단이 없음).
// 봇은 읽기·추가·「연결 해제」(줄 삭제)를 한다. 기록 자체는 저장하지 않고 볼 때마다 각 사이트 API에서 받는다.
// 봇의 15분 주기 시트 백업(googleSheets.js)은 자기 탭만 덮어쓰므로 이 탭들은 건드리지 않는다.
const { readSheetTab, sheetsRequest, rangeOf } = require("./premium");

const CACHE_MS = 60_000;
const nowKstText = () => new Date(Date.now() + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);

function createLinkStore({ tab, header }) {
  let links = new Map(); // userId → { name, account, rowNumber }
  let loadedAt = 0;
  let ensured = false;

  async function ensureTab() {
    if (ensured) return;
    const meta = await sheetsRequest("?fields=sheets.properties(title,sheetId)");
    if (!meta.sheets.some((s) => s.properties.title === tab)) {
      const created = await sheetsRequest(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title: tab } } }] }),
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
    const first = await sheetsRequest(`/values/${rangeOf(tab, "A1:Z1")}`);
    if (!first.values?.[0]?.length) {
      await sheetsRequest(`/values/${rangeOf(tab, "A1")}?valueInputOption=RAW`, { method: "PUT", body: JSON.stringify({ values: [header] }) });
    }
    ensured = true;
  }

  // 버튼을 누르자마자 연결 여부를 알아야 해서 메모리에 둔다(봇 시작 때와 1분마다, 확인 버튼이면 바로 다시 읽음).
  async function loadLinks(force = false) {
    if (!force && Date.now() - loadedAt < CACHE_MS) return links;
    const rows = await readSheetTab(tab); // 탭이 아직 없으면 빈 목록
    const next = new Map();
    rows.forEach((row, i) => {
      const userId = String(row[0] || "").trim();
      const account = String(row[2] || "").trim();
      if (userId && account) next.set(userId, { name: row[1] || "", account, rowNumber: i + 2 });
    });
    links = next;
    loadedAt = Date.now();
    return links;
  }

  const getLinked = (userId) => links.get(userId)?.account ?? null;

  async function saveLink(user, account) {
    await ensureTab();
    await loadLinks(true);
    const current = links.get(user.id);
    const values = [[user.id, user.name, account, nowKstText()]];
    if (current) {
      await sheetsRequest(`/values/${rangeOf(tab, `A${current.rowNumber}:D${current.rowNumber}`)}?valueInputOption=RAW`, {
        method: "PUT",
        body: JSON.stringify({ values }),
      });
    } else {
      await sheetsRequest(`/values/${rangeOf(tab, "A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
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
    const sheetId = meta.sheets.find((s) => s.properties.title === tab)?.properties.sheetId;
    await sheetsRequest(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        requests: [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: current.rowNumber - 1, endIndex: current.rowNumber } } }],
      }),
    });
    await loadLinks(true);
    return true;
  }

  return { loadLinks, getLinked, saveLink, removeLink };
}

const maishiftLinks = createLinkStore({
  tab: "maishift연결",
  header: ["디스코드ID", "디스코드 이름", "maishift 핸들", "연결 일시", "maishift 플레이어ID"],
});
const chunisupportLinks = createLinkStore({
  tab: "ChuniSupport연결",
  header: ["디스코드ID", "디스코드 이름", "ChuniSupport 유저명", "연결 일시"],
});

module.exports = { maishiftLinks, chunisupportLinks };
