const fs = require("node:fs");
const path = require("node:path");

const DATA_DIR = path.join(__dirname, "..", "..", "data");
const DATA_FILE = path.join(DATA_DIR, "guildConfig.json");

function loadAll() {
  if (!fs.existsSync(DATA_FILE)) return {};
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
}

function saveAll(configs) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(configs, null, 2));
}

const DEFAULT_LOG_OPTIONS = {
  messageDelete: false,
  messageEdit: false,
  voiceJoin: false,
  voiceLeave: false,
  profanityFilter: false,
  spamFilter: false,
  warnLog: false,
  raidAlert: false,
  raidAnnounce: false,
  raidAnnounceRelease: false,
};

function setLogChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), logChannelId: channelId };
  saveAll(configs);
}

function getLogChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.logChannelId ?? null;
}

function getLogOptions(guildId) {
  const configs = loadAll();
  return { ...DEFAULT_LOG_OPTIONS, ...(configs[guildId]?.logOptions ?? {}) };
}

function setLogOption(guildId, key, enabled) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  configs[guildId] = {
    ...current,
    logOptions: {
      ...DEFAULT_LOG_OPTIONS,
      ...(current.logOptions ?? {}),
      [key]: enabled,
    },
  };
  saveAll(configs);
}

function setLogTypeChannel(guildId, type, channelId) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  configs[guildId] = {
    ...current,
    logTypeChannels: { ...(current.logTypeChannels ?? {}), [type]: channelId },
  };
  saveAll(configs);
}

function getLogTypeChannels(guildId) {
  const configs = loadAll();
  return configs[guildId]?.logTypeChannels ?? {};
}

async function sendLog(guild, embed, type = null) {
  let channelId = null;
  if (type) {
    channelId = getLogTypeChannels(guild.id)[type] ?? null;
  }
  if (!channelId) channelId = getLogChannelId(guild.id);
  if (!channelId) return;

  const channel = guild.channels.cache.get(channelId);
  if (!channel) return;

  await channel.send({ embeds: [embed] }).catch(() => {});
}

const DEFAULT_WELCOME_OPTIONS = {
  joinEnabled: false,
  leaveEnabled: false,
  showCreatedAt: false,    // 계정 생성일
  showJoinedAt: false,     // 서버 입장일
  showLeftAt: false,       // 퇴장 일시 (퇴장 메시지 전용)
  showMemberCount: false,  // 현재 서버 인원수
  showInviter: false,      // 초대자 (입장 전용)
  joinCard: false,         // 입장 알림에 이미지 카드 붙이기
  leaveCard: false,        // 퇴장 알림에 이미지 카드 붙이기
};

// 입퇴장 이미지 카드 꾸미기(테마·문구). 문구에는 {이름} {서버} {인원}
// 앞 네 개는 무료 기본 테마, 뒤 여섯 개(sakura·snow·party·starry·constellation·balloon)는 유료 움직이는 GIF 템플릿(welcomeCard.js THEMES의 animated)
const WELCOME_CARD_THEMES = ["cream", "pink", "night", "mint", "sakura", "snow", "party", "starry", "constellation", "balloon"];
const DEFAULT_WELCOME_CARD = {
  theme: "cream",
  joinTitle: "환영해요!",
  joinSub: "",
  leaveTitle: "안녕히 가세요",
  leaveSub: "",
};

const DEFAULT_JOIN_MESSAGE = "{유저}님이 {서버}에 입장했습니다";
const DEFAULT_LEAVE_MESSAGE = "{유저}님이 {서버}에서 퇴장했습니다";

function setWelcomeChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), welcomeChannelId: channelId };
  saveAll(configs);
}

function getWelcomeChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.welcomeChannelId ?? null;
}

function setJoinChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), joinChannelId: channelId };
  saveAll(configs);
}

function getJoinChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.joinChannelId ?? configs[guildId]?.welcomeChannelId ?? null;
}

function setLeaveChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), leaveChannelId: channelId };
  saveAll(configs);
}

function getLeaveChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.leaveChannelId ?? configs[guildId]?.welcomeChannelId ?? null;
}

function getWelcomeOptions(guildId) {
  const configs = loadAll();
  return { ...DEFAULT_WELCOME_OPTIONS, ...(configs[guildId]?.welcomeOptions ?? {}) };
}

function setWelcomeOption(guildId, key, enabled) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  configs[guildId] = {
    ...current,
    welcomeOptions: {
      ...DEFAULT_WELCOME_OPTIONS,
      ...(current.welcomeOptions ?? {}),
      [key]: enabled,
    },
  };
  saveAll(configs);
}

function setWelcomeMessage(guildId, type, message) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  configs[guildId] = {
    ...current,
    welcomeMessages: {
      ...(current.welcomeMessages ?? {}),
      [type]: message,
    },
  };
  saveAll(configs);
}

function getWelcomeMessage(guildId, type) {
  const configs = loadAll();
  const defaultMessage = type === "join" ? DEFAULT_JOIN_MESSAGE : DEFAULT_LEAVE_MESSAGE;
  return configs[guildId]?.welcomeMessages?.[type] ?? defaultMessage;
}

function getWelcomeCard(guildId) {
  const configs = loadAll();
  return { ...DEFAULT_WELCOME_CARD, ...(configs[guildId]?.welcomeCard ?? {}) };
}

// updates: { theme?, joinTitle?, joinSub?, leaveTitle?, leaveSub? } — null이면 기본값으로
function setWelcomeCard(guildId, updates) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const next = { ...(current.welcomeCard ?? {}) };
  for (const [key, value] of Object.entries(updates ?? {})) {
    if (!(key in DEFAULT_WELCOME_CARD)) continue;
    if (value === null || value === undefined || value === "") delete next[key];
    else if (key === "theme") {
      if (WELCOME_CARD_THEMES.includes(value)) next.theme = value;
    } else next[key] = String(value).slice(0, 60);
  }
  configs[guildId] = { ...current, welcomeCard: next };
  saveAll(configs);
}

function resetWelcomeCard(guildId) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const { welcomeCard: _removed, ...rest } = current;
  configs[guildId] = rest;
  saveAll(configs);
}

const DEFAULT_SPAM_LEVEL = 3;

function setSpamLevel(guildId, level) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), spamLevel: level };
  saveAll(configs);
}

function getSpamLevel(guildId) {
  const configs = loadAll();
  return configs[guildId]?.spamLevel ?? DEFAULT_SPAM_LEVEL;
}

const DEFAULT_RAID_CONFIG = {
  enabled: false,
  action: "alert",
  alertChannelId: null,
  lockdown: false,
};

function setAnnounceChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), announceChannelId: channelId };
  saveAll(configs);
}

function getAnnounceChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.announceChannelId ?? null;
}

function getRaidConfig(guildId) {
  const configs = loadAll();
  return { ...DEFAULT_RAID_CONFIG, ...(configs[guildId]?.raidConfig ?? {}) };
}

function setRaidConfig(guildId, updates) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  configs[guildId] = {
    ...current,
    raidConfig: { ...DEFAULT_RAID_CONFIG, ...(current.raidConfig ?? {}), ...updates },
  };
  saveAll(configs);
}

function isRaidLocked(guildId) {
  const configs = loadAll();
  return configs[guildId]?.raidLocked ?? false;
}

function setRaidLocked(guildId, locked) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), raidLocked: locked };
  saveAll(configs);
}

const DEFAULT_LEVELUP_MESSAGE = "{유저}님이 레벨이 올라서 이제 {레벨}레벨이다냥!";

function setLevelUpChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), levelUpChannelId: channelId };
  saveAll(configs);
}

function getLevelUpChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.levelUpChannelId ?? null;
}

function setLevelUpMessage(guildId, message) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), levelUpMessage: message };
  saveAll(configs);
}

function getLevelUpMessage(guildId) {
  const configs = loadAll();
  return configs[guildId]?.levelUpMessage ?? DEFAULT_LEVELUP_MESSAGE;
}

function resetLevelUpMessage(guildId) {
  const configs = loadAll();
  if (configs[guildId]) delete configs[guildId].levelUpMessage;
  saveAll(configs);
}

// 레벨업 알림은 서버 관리자가 /레벨업알림설정에서 켜야만 보낸다.
// levelUpEnabled 키가 없던 예전 서버는 관리자가 채널이나 문구를 이미 정해 두었으면 켜진 것으로 본다.
function isLevelUpEnabled(guildId) {
  const config = loadAll()[guildId] ?? {};
  if (typeof config.levelUpEnabled === "boolean") return config.levelUpEnabled;
  return Boolean(config.levelUpChannelId || config.levelUpMessage);
}

function setLevelUpEnabled(guildId, enabled) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), levelUpEnabled: Boolean(enabled) };
  saveAll(configs);
}

const DEFAULT_TICKET_MESSAGE = "문의사항이 있으면 아래 버튼을 눌러 티켓을 생성해주세요";

function setTicketChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), ticketChannelId: channelId };
  saveAll(configs);
}

function getTicketChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.ticketChannelId ?? null;
}

function setTicketMessage(guildId, message) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), ticketMessage: message };
  saveAll(configs);
}

function getTicketMessage(guildId) {
  const configs = loadAll();
  return configs[guildId]?.ticketMessage ?? DEFAULT_TICKET_MESSAGE;
}

const DEFAULT_WARN_CONFIG = {
  logChannelId: null,
  maxCount: null,
  thresholds: [],
};

function getWarnConfig(guildId) {
  const configs = loadAll();
  return { ...DEFAULT_WARN_CONFIG, ...(configs[guildId]?.warnConfig ?? {}) };
}

function setWarnThreshold(guildId, count, roleId, action, duration = null) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const warnConfig = { ...DEFAULT_WARN_CONFIG, ...(current.warnConfig ?? {}) };
  warnConfig.thresholds = warnConfig.thresholds.filter((t) => t.count !== count);
  warnConfig.thresholds.push({ count, roleId: roleId ?? null, action, duration: duration ?? null });
  warnConfig.thresholds.sort((a, b) => a.count - b.count);
  configs[guildId] = { ...current, warnConfig };
  saveAll(configs);
}

function removeWarnThreshold(guildId, count) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const warnConfig = { ...DEFAULT_WARN_CONFIG, ...(current.warnConfig ?? {}) };
  warnConfig.thresholds = warnConfig.thresholds.filter((t) => t.count !== count);
  configs[guildId] = { ...current, warnConfig };
  saveAll(configs);
}

function setWarnMaxCount(guildId, maxCount) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const warnConfig = { ...DEFAULT_WARN_CONFIG, ...(current.warnConfig ?? {}) };
  warnConfig.maxCount = maxCount ?? null;
  configs[guildId] = { ...current, warnConfig };
  saveAll(configs);
}

function setWarnLogChannel(guildId, channelId) {
  const configs = loadAll();
  const current = configs[guildId] ?? {};
  const warnConfig = { ...DEFAULT_WARN_CONFIG, ...(current.warnConfig ?? {}) };
  warnConfig.logChannelId = channelId ?? null;
  configs[guildId] = { ...current, warnConfig };
  saveAll(configs);
}

function setWordChainChannel(guildId, channelId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), wordChainChannelId: channelId };
  saveAll(configs);
}

function getWordChainChannelId(guildId) {
  const configs = loadAll();
  return configs[guildId]?.wordChainChannelId ?? null;
}

// AI 대화("유미야 …")를 쓸 수 있는 채널 목록. 비어 있으면 그 서버에서는 AI 대화를 쓸 수 없다.
const AI_CHANNEL_LIMIT = 25; // 디스코드 채널 선택 메뉴 최대 선택 수와 같다

function getAiChannelIds(guildId) {
  const configs = loadAll();
  const ids = configs[guildId]?.aiChannelIds;
  return Array.isArray(ids) ? ids : [];
}

function setAiChannelIds(guildId, channelIds) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), aiChannelIds: [...new Set(channelIds)] };
  saveAll(configs);
}

function setSupportMessage(guildId, channelId, messageId) {
  const configs = loadAll();
  configs[guildId] = { ...(configs[guildId] ?? {}), supportChannelId: channelId, supportMessageId: messageId };
  saveAll(configs);
}

function getAllConfigs() {
  return loadAll();
}

module.exports = {
  setLogChannel,
  getLogChannelId,
  setLogTypeChannel,
  getLogTypeChannels,
  sendLog,
  getLogOptions,
  setLogOption,
  setWelcomeChannel,
  getWelcomeChannelId,
  setJoinChannel,
  getJoinChannelId,
  setLeaveChannel,
  getLeaveChannelId,
  getWelcomeOptions,
  setWelcomeOption,
  setWelcomeMessage,
  getWelcomeMessage,
  getWelcomeCard,
  setWelcomeCard,
  resetWelcomeCard,
  DEFAULT_WELCOME_CARD,
  WELCOME_CARD_THEMES,
  DEFAULT_JOIN_MESSAGE,
  DEFAULT_LEAVE_MESSAGE,
  setLevelUpChannel,
  getLevelUpChannelId,
  setLevelUpMessage,
  getLevelUpMessage,
  DEFAULT_LEVELUP_MESSAGE,
  resetLevelUpMessage,
  isLevelUpEnabled,
  setLevelUpEnabled,
  setTicketChannel,
  getTicketChannelId,
  setTicketMessage,
  getTicketMessage,
  DEFAULT_TICKET_MESSAGE,
  setSpamLevel,
  getSpamLevel,
  getRaidConfig,
  setRaidConfig,
  isRaidLocked,
  setRaidLocked,
  setWordChainChannel,
  getWordChainChannelId,
  AI_CHANNEL_LIMIT,
  getAiChannelIds,
  setAiChannelIds,
  setSupportMessage,
  getAllConfigs,
  getWarnConfig,
  setWarnThreshold,
  removeWarnThreshold,
  setWarnMaxCount,
  setWarnLogChannel,
  setAnnounceChannel,
  getAnnounceChannelId,
};
