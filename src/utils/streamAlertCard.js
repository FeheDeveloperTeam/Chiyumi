// 라이브 방송 알림 카드: 방송 제목·카테고리·태그·방송 화면이 담긴 카드와 「바로가기」 버튼.
// 알림마다 card 설정(streamAlerts.json의 card 필드)으로 켜고 끄거나 모양을 바꾼다. 없는 값은 기본값으로 본다.
//   card: { enabled, color("#RRGGBB"), category, tags, image, button }
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const { nya } = require("./nya");

const PREFIX = "streamalert:card";
const VIEW_PREFIX = "streamalert:card:"; // streamalert:card:<알림ID>
const SET_PREFIX = "streamalert:cardset:"; // streamalert:cardset:<알림ID>:<항목>
const FORM_PREFIX = "streamalert:cardform:"; // 색·버튼 문구 입력 창 열기
const MODAL_PREFIX = "streamalert:cardmodal:"; // 입력 창 제출
const BACK_PREFIX = "streamalert:cardback:";

// 카드는 라이브 알림에만 쓴다(유튜브 업로드 알림은 디스코드가 영상 미리보기를 자동으로 붙인다).
const CARD_PLATFORMS = new Set(["youtube", "chzzk", "soop"]);
const DEFAULT_COLORS = { chzzk: "#00FFA3", soop: "#2F6BFF", youtube: "#FF0033" };
const PLATFORM_NAMES = { youtube: "유튜브 라이브", chzzk: "치지직", soop: "SOOP" };
const DEFAULT_BUTTON = "바로가기";
const COLOR_RE = /^#?([0-9a-f]{6})$/i;
const TOGGLES = [
  { key: "category", label: "카테고리" },
  { key: "tags", label: "태그" },
  { key: "image", label: "방송 화면" },
];

function normalizeColor(value) {
  const m = COLOR_RE.exec(String(value ?? "").trim());
  return m ? `#${m[1].toUpperCase()}` : null;
}

function cardSettings(alert) {
  const c = alert.card ?? {};
  return {
    supported: CARD_PLATFORMS.has(alert.platform),
    enabled: CARD_PLATFORMS.has(alert.platform) && c.enabled !== false,
    color: normalizeColor(c.color) ?? DEFAULT_COLORS[alert.platform] ?? "#5865F2",
    category: c.category !== false,
    tags: c.tags !== false,
    image: c.image !== false,
    button: String(c.button ?? "").trim().slice(0, 80) || DEFAULT_BUTTON,
  };
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const isHttp = (url) => /^https?:\/\//.test(url ?? "");

// info: checkIsLive 결과(title, channelName, profileImage, category, tags, image, openedAt)
function buildLiveCard(alert, info, liveUrl) {
  const s = cardSettings(alert);
  const name = alert.channelName || info.channelName || "방송인";
  const embed = new EmbedBuilder()
    .setColor(parseInt(s.color.slice(1), 16))
    .setAuthor({
      name: clip(info.channelName || name, 256),
      url: liveUrl,
      ...(isHttp(info.profileImage) ? { iconURL: info.profileImage } : {}),
    })
    .setTitle(clip(info.title || "방송 중", 256))
    .setURL(liveUrl)
    .setDescription(`${name} 님이 방송을 시작했습니다.`)
    .setFooter({ text: PLATFORM_NAMES[alert.platform] ?? "방송" })
    .setTimestamp(info.openedAt instanceof Date && !Number.isNaN(info.openedAt.getTime()) ? info.openedAt : new Date());
  if (s.category && info.category) embed.addFields({ name: "카테고리", value: clip(info.category, 1024) });
  if (s.tags && info.tags?.length) {
    const tags = info.tags.map((t) => `\`${String(t).replace(/`/g, "'")}\``).join(" ");
    embed.addFields({ name: "태그", value: clip(tags, 1024) });
  }
  if (s.image && isHttp(info.image)) embed.setImage(info.image);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(liveUrl).setLabel(s.button),
  );
  return { embeds: [embed], components: [row] };
}

// ── 설정 화면(/방송알림 → 알림 고르기 → 「알림 카드」) ──

const SAMPLE_INFO = {
  title: "방송 제목이 여기에 나와요",
  category: "토크",
  tags: ["소통", "노래", "신입"],
};

function buildCardSettingsView(alert) {
  const { buildLiveUrl, buildNotificationContent } = require("./streamAlert");
  const s = cardSettings(alert);
  const liveUrl = buildLiveUrl(alert);
  const info = { ...SAMPLE_INFO, openedAt: new Date() };
  const id = alert.id;

  const guide = [
    `**${alert.channelName}** 알림 모양을 정합니다. 아래는 미리보기입니다`,
    s.enabled
      ? "제목·카테고리·태그는 예시이고, 실제 알림에는 그 방송의 내용과 방송 화면이 들어갑니다"
      : "지금은 카드 없이 글과 링크만 보냅니다",
  ]
    .map(nya)
    .join("\n");

  const toggleRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${SET_PREFIX}${id}:enabled`)
      .setLabel(s.enabled ? "카드 켜짐" : "카드 꺼짐")
      .setEmoji(s.enabled ? "🟢" : "⚪")
      .setStyle(s.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
    ...TOGGLES.map((t) =>
      new ButtonBuilder()
        .setCustomId(`${SET_PREFIX}${id}:${t.key}`)
        .setLabel(t.label)
        .setEmoji(s[t.key] ? "✅" : "⬜")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(!s.enabled),
    ),
  );
  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${FORM_PREFIX}${id}`)
      .setLabel("색·버튼 문구")
      .setEmoji("🎨")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!s.enabled),
    new ButtonBuilder().setCustomId(`${SET_PREFIX}${id}:reset`).setLabel("기본값으로").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${BACK_PREFIX}${id}`).setLabel("돌아가기").setStyle(ButtonStyle.Secondary),
  );

  if (!s.enabled) {
    const text = buildNotificationContent(alert, info);
    return {
      content: guide,
      embeds: [new EmbedBuilder().setColor(0x2b2d31).setTitle("미리보기 (글 알림)").setDescription(clip(text, 4000))],
      components: [toggleRow, actionRow],
      allowedMentions: { parse: [] },
    };
  }
  const preview = buildLiveCard(alert, info, liveUrl);
  const content = buildNotificationContent(alert, info, { card: true });
  return {
    content: `${guide}\n\n-# 알림 문구: ${clip(content.replace(/\n/g, " "), 300)}`,
    embeds: preview.embeds,
    components: [preview.components[0], toggleRow, actionRow],
    allowedMentions: { parse: [] },
  };
}

function buildCardModal(alert) {
  const s = cardSettings(alert);
  return new ModalBuilder()
    .setCustomId(`${MODAL_PREFIX}${alert.id}`)
    .setTitle("알림 카드 꾸미기")
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("color")
          .setLabel("카드 왼쪽 줄 색 (#RRGGBB · 비우면 기본색)")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder(DEFAULT_COLORS[alert.platform] ?? "#5865F2")
          .setValue(alert.card?.color ? s.color : "")
          .setRequired(false)
          .setMaxLength(7),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId("button")
          .setLabel("버튼 문구 (비우면 「바로가기」)")
          .setStyle(TextInputStyle.Short)
          .setPlaceholder(DEFAULT_BUTTON)
          .setValue(alert.card?.button ? s.button : "")
          .setRequired(false)
          .setMaxLength(40),
      ),
    );
}

async function handleStreamAlertCard(interaction) {
  const { getGuildAlerts, updateAlert } = require("./streamAlert");
  const { buildStreamAlertPage } = require("../commands/streamAlert");
  const guildId = interaction.guild.id;
  const id = interaction.customId;
  const alertId = id.slice(id.indexOf(":", PREFIX.length) + 1).split(":")[0];
  const alerts = getGuildAlerts(guildId);
  const index = alerts.findIndex((a) => a.id === alertId);
  const alert = alerts[index];
  if (!alert || !cardSettings(alert).supported) {
    await interaction.update({ ...buildStreamAlertPage(alerts, 0), content: nya("알림을 찾을 수 없습니다. 다시 시도해주세요.") });
    return;
  }
  const save = (card) => {
    updateAlert(guildId, alert.id, { card });
    alert.card = card;
  };

  if (id.startsWith(BACK_PREFIX)) {
    await interaction.update(buildStreamAlertPage(alerts, index));
    return;
  }
  if (id.startsWith(FORM_PREFIX)) {
    await interaction.showModal(buildCardModal(alert));
    return;
  }
  if (id.startsWith(MODAL_PREFIX)) {
    const colorRaw = interaction.fields.getTextInputValue("color").trim();
    const button = interaction.fields.getTextInputValue("button").trim();
    const color = colorRaw ? normalizeColor(colorRaw) : null;
    if (colorRaw && !color) {
      await interaction.update({
        ...buildCardSettingsView(alert),
        content: nya("색은 #00FFA3처럼 # 뒤에 16진수 여섯 자리로 적어주세요.") + "\n(오류 코드: STREAM-004)",
      });
      return;
    }
    const card = { ...(alert.card ?? {}) };
    if (color) card.color = color;
    else delete card.color;
    if (button) card.button = button.slice(0, 80);
    else delete card.button;
    save(card);
    await interaction.update(buildCardSettingsView(alert));
    return;
  }
  if (id.startsWith(SET_PREFIX)) {
    const key = id.split(":").pop();
    const s = cardSettings(alert);
    if (key === "reset") save({});
    else if (key === "enabled" || TOGGLES.some((t) => t.key === key)) save({ ...(alert.card ?? {}), [key]: !s[key] });
    await interaction.update(buildCardSettingsView(alert));
    return;
  }
  await interaction.update(buildCardSettingsView(alert));
}

const isStreamAlertCardId = (customId) => customId.startsWith(PREFIX);

module.exports = {
  VIEW_PREFIX,
  CARD_PLATFORMS,
  cardSettings,
  buildLiveCard,
  buildCardSettingsView,
  handleStreamAlertCard,
  isStreamAlertCardId,
};
