const { Events, ActivityType } = require("discord.js");
const { nya } = require("../utils/nya");
const { syncDataToSheets } = require("../utils/googleSheets");
const { checkExpiredProfiles } = require("../utils/premium");
const { prewarmWelcomeGifPacks } = require("../utils/welcomeGifPack");
const { maishiftLinks, chunisupportLinks } = require("../utils/gameLinks");
const { isChunisupportConfigured } = require("../utils/chunisupport");
const { isMaishiftConfigured } = require("../utils/maishift");
const { updateDailyPrices } = require("../utils/stocks");
const { applyDailyInterest } = require("../utils/bank");
const { buildSupportEmbed } = require("../utils/supportInfo");
const { getAllConfigs } = require("../utils/guildConfig");
const { checkAllStreams } = require("../utils/streamAlert");
const { cacheGuildInvites } = require("../utils/inviteTracker");
const { startPresenceSnapshotLoop } = require("../utils/presenceSnapshot");

const SHEETS_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const KST_TIMEZONE = "Asia/Seoul";

function updatePresence(client) {
  client.user.setPresence({
    status: "online",
    activities: [
      {
        name: nya(`${client.guilds.cache.size}개의 서버를 관리하고 있다`),
        type: ActivityType.Watching,
      },
    ],
  });
}

function rotatePresence(client) {
  const statuses = [
    nya(`${client.guilds.cache.size}개의 서버를 관리하고 있다`),
    nya("'유미야'로 대화 시작하세요"),
  ];
  const name = statuses[Math.floor(Math.random() * statuses.length)];
  client.user.setPresence({
    status: "online",
    activities: [{ name, type: ActivityType.Watching }],
  });
}

async function runSheetsSync(client) {
  try {
    await syncDataToSheets(client);
  } catch (error) {
    console.error("구글 시트 동기화 실패:", error);
  }
}

function getMsUntilNextKstMidnight() {
  const now = new Date();
  const kstNow = new Date(now.toLocaleString("en-US", { timeZone: KST_TIMEZONE }));
  const nextMidnight = new Date(kstNow);
  nextMidnight.setHours(24, 0, 0, 0);
  return nextMidnight.getTime() - kstNow.getTime();
}

function runDailyTasks() {
  try {
    updateDailyPrices();
  } catch (error) {
    console.error("주가 변동 실패:", error);
  }
  try {
    applyDailyInterest();
  } catch (error) {
    console.error("은행 이자 적용 실패:", error);
  }
}

function scheduleDailyTasks() {
  const delay = getMsUntilNextKstMidnight();
  setTimeout(() => {
    runDailyTasks();
    setInterval(runDailyTasks, 24 * 60 * 60 * 1000);
  }, delay);
}

async function updateSupportMessages(client) {
  const configs = getAllConfigs();
  for (const [guildId, config] of Object.entries(configs)) {
    const { supportChannelId, supportMessageId } = config;
    if (!supportChannelId || !supportMessageId) continue;
    try {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) continue;
      const channel = guild.channels.cache.get(supportChannelId);
      if (!channel) continue;
      const message = await channel.messages.fetch(supportMessageId).catch(() => null);
      if (!message) continue;
      await message.edit({ embeds: [buildSupportEmbed()] });
    } catch {
      // 메시지 삭제됐거나 채널 없으면 무시
    }
  }
}

function getMsUntilNextKstHour(targetHour) {
  const now = new Date();
  const kstNow = new Date(now.toLocaleString("en-US", { timeZone: KST_TIMEZONE }));
  const next = new Date(kstNow);
  next.setHours(targetHour, 0, 0, 0);
  if (next <= kstNow) next.setDate(next.getDate() + 1);
  return next.getTime() - kstNow.getTime();
}

function scheduleSupportUpdates(client) {
  for (const hour of [19, 0]) {
    const delay = getMsUntilNextKstHour(hour);
    setTimeout(() => {
      updateSupportMessages(client);
      setInterval(() => updateSupportMessages(client), 24 * 60 * 60 * 1000);
    }, delay);
  }
}

module.exports = {
  name: Events.ClientReady,
  once: true,
  execute(client) {
    console.log(`${client.user.tag} 봇이 준비되었습니다.`);
    updatePresence(client);
    client.on(Events.GuildCreate, () => updatePresence(client));
    client.on(Events.GuildDelete, () => updatePresence(client));

    for (const guild of client.guilds.cache.values()) {
      cacheGuildInvites(guild).catch(() => {});
    }

    runSheetsSync(client);
    setInterval(() => runSheetsSync(client), SHEETS_SYNC_INTERVAL_MS);

    // 유료 봇 프로필: 이용권이 끝난 서버는 기본 프로필로 되돌린다(시트 「유료이용권」·「봇프로필」).
    const runProfileExpiry = () => checkExpiredProfiles(client).catch((err) => console.error("[봇프로필] 만료 확인 실패:", err.message));
    runProfileExpiry();
    setInterval(runProfileExpiry, 30 * 60 * 1000);

    // 입퇴장 GIF 카드: 공유 드라이브의 「움직이는 배경 묶음」을 봇 디스크에 받아 둔다(1분 뒤, 이미 있으면 건너뜀)
    setTimeout(() => prewarmWelcomeGifPacks().catch((err) => console.error("[입퇴장 GIF] 미리 받기 실패:", err.message)), 60 * 1000);

    // 마이마이 DX: /전적검색 버튼을 누르자마자 핸들 입력 창을 띄울지 정하려고 maishift 연결 목록을 메모리에 둔다.
    if (isMaishiftConfigured()) {
      const runMaishiftLinks = () => maishiftLinks.loadLinks(true).catch((err) => console.error("[maishift] 연결 목록 읽기 실패:", err.message));
      runMaishiftLinks();
      setInterval(runMaishiftLinks, 60 * 1000);
    }
    // 츄니즘: 같은 이유로 ChuniSupport 연결 목록을 메모리에 둔다.
    if (isChunisupportConfigured()) {
      const runChuniLinks = () => chunisupportLinks.loadLinks(true).catch((err) => console.error("[ChuniSupport] 연결 목록 읽기 실패:", err.message));
      runChuniLinks();
      setInterval(runChuniLinks, 60 * 1000);
    }

    checkAllStreams(client).catch(() => {});
    setInterval(() => checkAllStreams(client).catch(() => {}), 5 * 60 * 1000);

    setInterval(() => rotatePresence(client), 20 * 1000);

    scheduleDailyTasks();
    updateSupportMessages(client).catch(() => {});
    scheduleSupportUpdates(client);

    startPresenceSnapshotLoop(client);
  },
};
