// /입퇴장 첫 화면: 지금 설정을 한눈에(입장·퇴장 / 보내는 방식 / GIF 템플릿 이용권 / 함께 보여 줄 정보) 보여 주고,
// 아래 버튼으로 바꾼다. 글이 너무 많지 않게 상태는 짧은 칸으로, 자세한 꾸미기는 「🎨 카드 꾸미기」 화면으로 보낸다.
//  1줄: 보내는 방식 전환(💬 글 · 🖼️ 이미지 카드) + 🎨 카드 꾸미기
//  2줄: 입장·퇴장 알림 켜기 + 채널
//  3줄: 문구 고치기 + 테스트
//  4줄: 함께 보여 줄 정보(여러 개 고르기)
//  5줄: 💎 GIF 템플릿 이용 중 표시 또는 이용권 신청 링크 + 웹 대시보드 링크
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");
const { nya } = require("../utils/nya");
const {
  getJoinChannelId,
  getLeaveChannelId,
  getWelcomeOptions,
  getWelcomeMessage,
  getWelcomeCard,
} = require("../utils/guildConfig");
const { THEMES } = require("../utils/welcomeCard");
const { getWelcomeCardPassInfo, PREMIUM_APPLY_URL } = require("../utils/premium");

const INFO_TOGGLES = [
  { key: "showCreatedAt", label: "계정 생성일", emoji: "📅" },
  { key: "showJoinedAt", label: "서버 입장일", emoji: "🚪" },
  { key: "showInviter", label: "초대자", emoji: "✉️", note: "입장 알림만" },
  { key: "showLeftAt", label: "퇴장 일시", emoji: "🕒", note: "퇴장 알림만" },
  { key: "showMemberCount", label: "현재 인원", emoji: "👥" },
];
const INFO_SELECT_ID = "welcome-info-select";
const MODE_PREFIX = "welcome-mode:"; // + text | card
const DASHBOARD_URL = (guildId) => `https://www.fehe.dev/DiscordBot/Chiyumi/servers/${guildId}/welcome`;

// 문구 한 줄 미리보기(줄바꿈·제목 기호를 걷어 내고 짧게)
function messagePreview(text) {
  const one = String(text ?? "")
    .replace(/^[ \t]*(?:#{1,3}|-#|>{1,3})[ \t]+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return one.length > 46 ? `${one.slice(0, 45)}…` : one || "(비어 있음)";
}

// 보내는 방식: 둘 다 카드면 card, 둘 다 글이면 text, 섞였으면 mixed
function sendModeOf(options) {
  if (options.joinCard && options.leaveCard) return "card";
  if (!options.joinCard && !options.leaveCard) return "text";
  return "mixed";
}

function themeText(guildId, pass) {
  const theme = THEMES[getWelcomeCard(guildId).theme] ?? THEMES.cream;
  const name = `${theme.label}${theme.animated ? " (GIF)" : ""}`;
  // 이용권이 없는데 GIF 템플릿이 저장돼 있으면 실제로는 크림으로 나간다
  return theme.premium && pass && !pass.active ? `크림 · 🔒 ${theme.label}은 이용권 필요` : name;
}

function passText(pass) {
  if (!pass) return "확인 중이거나 확인하지 못했어요";
  if (pass.active) return pass.permanent ? "✅ **이용 중** · 영구" : `✅ **이용 중** · ${pass.endDate}까지`;
  return "🔒 이용권 없음 · 기본 테마 4가지는 무료";
}

function buildWelcomeEmbed(guildId, pass = null) {
  const options = getWelcomeOptions(guildId);
  const side = (type) => {
    const isJoin = type === "join";
    const on = isJoin ? options.joinEnabled : options.leaveEnabled;
    const channelId = isJoin ? getJoinChannelId(guildId) : getLeaveChannelId(guildId);
    const state = !on ? "⬜ 꺼짐" : channelId ? `✅ 켜짐 · <#${channelId}>` : "⚠️ 켜짐 · **채널을 골라 주세요**";
    return `${state}\n-# 「${messagePreview(getWelcomeMessage(guildId, type))}」`;
  };
  const mode = sendModeOf(options);
  const modeText =
    mode === "card"
      ? `🖼️ **이미지 카드** · ${themeText(guildId, pass)}`
      : mode === "text"
        ? "💬 **글(임베드)**"
        : `${options.joinCard ? "입장은 🖼️ 카드" : "입장은 💬 글"} · ${options.leaveCard ? "퇴장은 🖼️ 카드" : "퇴장은 💬 글"}`;
  const info = INFO_TOGGLES.filter(({ key }) => options[key]).map(({ label }) => label);

  return new EmbedBuilder()
    .setTitle("👋 입퇴장 알림")
    .setDescription(nya("멤버가 들어오거나 나갈 때 채널에 알림을 보냅니다") + "\n-# 문구에 {유저}·{서버}를 넣으면 이름으로 바뀌어요")
    .addFields(
      { name: "📥 입장", value: side("join"), inline: true },
      { name: "📤 퇴장", value: side("leave"), inline: true },
      { name: "​", value: "​", inline: true },
      { name: "보내는 방식", value: modeText, inline: true },
      { name: "💎 GIF 템플릿", value: passText(pass), inline: true },
      { name: "​", value: "​", inline: true },
      { name: "함께 보여 줄 정보", value: info.length ? info.join(" · ") : "없음" },
    )
    .setColor(0xe1aa74);
}

function buildWelcomeRows(guildId, pass = null) {
  const options = getWelcomeOptions(guildId);
  const mode = sendModeOf(options);
  const onOff = (on) => (on ? ButtonStyle.Success : ButtonStyle.Secondary);

  const modeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${MODE_PREFIX}text`)
      .setLabel(mode === "text" ? "💬 글로 보내는 중" : "💬 글로 보내기")
      .setStyle(mode === "text" ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(mode === "text"),
    new ButtonBuilder()
      .setCustomId(`${MODE_PREFIX}card`)
      .setLabel(mode === "card" ? "🖼️ 이미지 카드로 보내는 중" : "🖼️ 이미지 카드로 보내기")
      .setStyle(mode === "card" ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(mode === "card"),
    new ButtonBuilder().setCustomId("welcome-card:view:join").setLabel("🎨 카드 꾸미기").setStyle(ButtonStyle.Primary),
  );

  const alertRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("welcome-toggle:joinEnabled")
      .setLabel(`입장 알림 ${options.joinEnabled ? "켜짐" : "꺼짐"}`)
      .setStyle(onOff(options.joinEnabled)),
    new ButtonBuilder()
      .setCustomId("welcome-toggle:leaveEnabled")
      .setLabel(`퇴장 알림 ${options.leaveEnabled ? "켜짐" : "꺼짐"}`)
      .setStyle(onOff(options.leaveEnabled)),
    new ButtonBuilder().setCustomId("welcome-action:join-channel").setLabel("📥 입장 채널").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("welcome-action:leave-channel").setLabel("📤 퇴장 채널").setStyle(ButtonStyle.Primary),
  );

  const textRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("welcome-action:join-message").setLabel("✏️ 입장 문구").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("welcome-action:leave-message").setLabel("✏️ 퇴장 문구").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("welcome-action:test-join").setLabel("🧪 입장 테스트").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("welcome-action:test-leave").setLabel("🧪 퇴장 테스트").setStyle(ButtonStyle.Secondary),
  );

  const infoRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(INFO_SELECT_ID)
      .setPlaceholder("함께 보여 줄 정보 고르기 (여러 개, 비우면 없음)")
      .setMinValues(0)
      .setMaxValues(INFO_TOGGLES.length)
      .addOptions(
        INFO_TOGGLES.map(({ key, label, emoji, note }) => ({
          label,
          value: key,
          emoji,
          description: note,
          default: Boolean(options[key]),
        })),
      ),
  );

  // GIF 템플릿 이용 중이면 「이용 중」 표시(누를 수 없음), 아니면 신청 링크
  const passButton = pass?.active
    ? new ButtonBuilder()
        .setCustomId("welcome-pass:on")
        .setLabel(pass.permanent ? "💎 GIF 템플릿 이용 중 · 영구" : `💎 GIF 템플릿 이용 중 · ${pass.endDate}까지`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(true)
    : new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("💎 GIF 템플릿 이용권 신청").setURL(PREMIUM_APPLY_URL);
  const linkRow = new ActionRowBuilder().addComponents(
    passButton,
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("🌐 웹 대시보드에서 설정").setURL(DASHBOARD_URL(guildId)),
  );

  return [modeRow, alertRow, textRow, infoRow, linkRow];
}

// 화면 한 벌(임베드 + 버튼). 이용권은 5분 기억을 쓰고, 못 읽으면 「확인하지 못했어요」로 둔다
async function buildWelcomeView(guildId) {
  const pass = await getWelcomeCardPassInfo(guildId).catch(() => null);
  return { content: null, embeds: [buildWelcomeEmbed(guildId, pass)], components: buildWelcomeRows(guildId, pass) };
}

module.exports = {
  category: "관리",
  data: new SlashCommandBuilder()
    .setName("welcome")
    .setNameLocalizations({ ko: "입퇴장" })
    .setDescription("Configure join/leave announcement messages")
    .setDescriptionLocalizations({
      ko: nya("입장 및 퇴장 알림 메시지를 설정합니다"),
    })
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(interaction) {
    await interaction.deferReply({ ephemeral: true });
    await interaction.editReply(await buildWelcomeView(interaction.guild.id));
  },

  buildWelcomeEmbed,
  buildWelcomeRows,
  buildWelcomeView,
  INFO_TOGGLES,
  INFO_SELECT_ID,
  MODE_PREFIX,
};
