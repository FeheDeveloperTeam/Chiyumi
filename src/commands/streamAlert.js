const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { nya } = require("../utils/nya");
const { getGuildAlerts } = require("../utils/streamAlert");
const { VIEW_PREFIX: CARD_VIEW_PREFIX, cardSettings } = require("../utils/streamAlertCard");

const PLATFORM_LABELS = {
  youtube: "유튜브 라이브",
  youtube_upload: "유튜브 업로드",
  chzzk: "치지직",
  soop: "SOOP",
};
const PLATFORM_EMOJIS = { youtube: "🔴", youtube_upload: "📹", chzzk: "🟢", soop: "🔵" };

function alertDisplayName(alert) {
  return alert.channelName.length > 20 ? alert.channelName.slice(0, 20) + "…" : alert.channelName;
}

function buildAlertDetailEmbed(alert, index, total) {
  const card = cardSettings(alert);
  return new EmbedBuilder()
    .setTitle(`📡 방송 알림 (${index + 1} / ${total})`)
    .setColor(0x5865f2)
    .setDescription(
      [
        `**플랫폼** ${PLATFORM_EMOJIS[alert.platform]} ${PLATFORM_LABELS[alert.platform]}`,
        `**채널** [${alertDisplayName(alert)}](${alert.channelLink})`,
        `**알림 채널** <#${alert.notifChannelId}>`,
        `**알림 메시지** ${alert.customText || "(기본 메시지)"}`,
        `**멘션** ${alert.mention === "none" ? "없음" : `@${alert.mention}`}`,
        ...(card.supported
          ? [`**알림 모양** ${card.enabled ? "카드 (방송 제목·카테고리·태그·방송 화면 + 버튼)" : "글과 링크"}`]
          : []),
        ``,
        `📝 **알림 메시지 변수 안내**`,
        ...(alert.platform === "youtube_upload" ? [
          `\`{name}\` 채널명 · \`{title}\` 영상 제목 · \`{url}\` 영상 링크 (썸네일)`,
          `사용하지 않은 변수는 메시지 맨 뒤에 자동으로 붙습니다`,
        ] : [
          `\`{name}\` 채널명 · \`{title}\` 방송 제목 · \`{url}\` 방송 링크 (썸네일)`,
          card.enabled
            ? `알림 문구 아래에 방송 카드와 바로가기 버튼이 붙습니다. 모양은 「알림 카드」에서 바꿀 수 있습니다`
            : `\`{url}\` 를 넣지 않으면 링크가 메시지 맨 뒤에 자동으로 붙고, 그 아래에 방송 제목이 담긴 카드가 나옵니다`,
        ]),
      ].join("\n"),
    );
}

function buildEmptyEmbed() {
  return new EmbedBuilder()
    .setTitle("📡 방송 알림")
    .setColor(0x5865f2)
    .setDescription("등록된 방송 알림이 없습니다.");
}

function buildStreamAlertPage(alerts, index = 0) {
  if (alerts.length === 0) {
    return {
      content: null,
      embeds: [buildEmptyEmbed()],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("streamalert:action:add")
            .setLabel("추가")
            .setStyle(ButtonStyle.Primary),
        ),
      ],
    };
  }

  const i = Math.max(0, Math.min(index, alerts.length - 1));
  const alert = alerts[i];

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`streamalert:nav:${i - 1}`)
      .setLabel("◀")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(i === 0),
    new ButtonBuilder()
      .setCustomId("streamalert:page:label")
      .setLabel(`${i + 1} / ${alerts.length}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`streamalert:nav:${i + 1}`)
      .setLabel("▶")
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(i >= alerts.length - 1),
  );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`streamalert:delete:${alert.id}`)
      .setLabel("삭제")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`streamalert:edit:${alert.id}`)
      .setLabel("수정")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`streamalert:test:${alert.id}`)
      .setLabel("테스트")
      .setStyle(ButtonStyle.Secondary),
    ...(cardSettings(alert).supported
      ? [
          new ButtonBuilder()
            .setCustomId(`${CARD_VIEW_PREFIX}${alert.id}`)
            .setLabel("알림 카드")
            .setEmoji("🎨")
            .setStyle(ButtonStyle.Secondary),
        ]
      : []),
    new ButtonBuilder()
      .setCustomId("streamalert:action:add")
      .setLabel("추가")
      .setStyle(ButtonStyle.Primary),
  );

  return {
    content: null,
    embeds: [buildAlertDetailEmbed(alert, i, alerts.length)],
    components: [navRow, actionRow],
  };
}

function buildPlatformButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("streamalert:platform:youtube_upload")
        .setLabel("유튜브 업로드")
        .setEmoji("📹")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("streamalert:platform:youtube")
        .setLabel("유튜브 라이브")
        .setEmoji("🔴")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("streamalert:platform:chzzk")
        .setLabel("치지직")
        .setEmoji("🟢")
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId("streamalert:platform:soop")
        .setLabel("SOOP")
        .setEmoji("🔵")
        .setStyle(ButtonStyle.Secondary),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("streamalert:action:cancel")
        .setLabel("취소")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

async function execute(interaction) {
  const alerts = getGuildAlerts(interaction.guild.id);
  await interaction.reply({
    ...buildStreamAlertPage(alerts, 0),
    ephemeral: true,
  });
}

module.exports = {
  category: "관리",
  data: new SlashCommandBuilder()
    .setName("streamalert")
    .setNameLocalizations({ ko: "방송알림" })
    .setDescription("방송 알림을 관리합니다")
    .setDescriptionLocalizations({ ko: "방송 알림을 관리합니다" })
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),
  execute,
  buildStreamAlertPage,
  buildPlatformButtons,
  PLATFORM_LABELS,
  PLATFORM_EMOJIS,
};
