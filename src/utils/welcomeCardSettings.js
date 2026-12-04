// /입퇴장 → 「🎨 카드 꾸미기」 화면: 테마 고르기, 카드 문구 설정, 입장·퇴장 미리보기, 기본값으로, 돌아가기
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const { nya } = require("./nya");
const { getWelcomeCard, setWelcomeCard, resetWelcomeCard, getWelcomeOptions } = require("./guildConfig");
const { buildWelcomeCardImage, THEMES } = require("./welcomeCard");

const PREFIX = "welcome-card";
const VIEW_PREFIX = "welcome-card:view:"; // + join|leave(미리보기 종류)
const THEME_ID = "welcome-card:theme:"; // + join|leave
const TEXT_ID = "welcome-card:text:";
const RESET_ID = "welcome-card:reset:";
const BACK_ID = "welcome-card:back";
const MODAL_ID = "welcome-card:modal:";
const PREVIEW_FILE = "welcome-card-preview.png";

const isWelcomeCardId = (id) => typeof id === "string" && id.startsWith(PREFIX);

async function buildCardView(interaction, previewType = "join") {
  const guild = interaction.guild;
  const card = getWelcomeCard(guild.id);
  const options = getWelcomeOptions(guild.id);
  const member = interaction.member;
  const user = interaction.user;
  const png = await buildWelcomeCardImage({
    type: previewType,
    avatarUrl: (member?.displayAvatarURL ? member : user).displayAvatarURL({ extension: "png", size: 256 }),
    displayName: member?.displayName ?? user.globalName ?? user.username,
    username: user.username,
    guildName: guild.name,
    memberCount: guild.memberCount,
    card,
  });

  const embed = new EmbedBuilder()
    .setTitle("🎨 입퇴장 카드 꾸미기")
    .setDescription(
      [
        nya("입퇴장 알림에 붙는 이미지 카드의 테마와 문구를 바꿀 수 있습니다"),
        nya("카드 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 넣을 수 있습니다"),
        `입장 카드: **${options.joinCard ? "켜짐" : "꺼짐"}** · 퇴장 카드: **${options.leaveCard ? "켜짐" : "꺼짐"}** (켜고 끄기는 /입퇴장 첫 화면)`,
        `-# 아래는 ${previewType === "join" ? "입장" : "퇴장"} 카드 미리보기예요(내 프로필로 그림)`,
      ].join("\n"),
    )
    .addFields(
      { name: "테마", value: THEMES[card.theme]?.label ?? card.theme, inline: true },
      { name: "입장 제목 · 문구", value: `${card.joinTitle}\n${card.joinSub}`, inline: true },
      { name: "퇴장 제목 · 문구", value: `${card.leaveTitle}\n${card.leaveSub}`, inline: true },
    )
    .setImage(`attachment://${PREVIEW_FILE}`)
    .setColor(0xe1aa74);

  const themeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${THEME_ID}${previewType}`)
      .setPlaceholder("카드 테마 고르기")
      .addOptions(
        Object.entries(THEMES).map(([value, t]) => ({ label: t.label, value, default: value === card.theme })),
      ),
  );
  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${VIEW_PREFIX}${previewType === "join" ? "leave" : "join"}`)
      .setLabel(previewType === "join" ? "퇴장 카드 미리보기" : "입장 카드 미리보기")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`${TEXT_ID}${previewType}`).setLabel("✏️ 카드 문구 설정").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`${RESET_ID}${previewType}`).setLabel("기본값으로").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(BACK_ID).setLabel("돌아가기").setStyle(ButtonStyle.Secondary),
  );

  return {
    content: null,
    embeds: [embed],
    components: [themeRow, buttonRow],
    files: [new AttachmentBuilder(png, { name: PREVIEW_FILE })],
  };
}

function buildTextModal(guildId, previewType) {
  const card = getWelcomeCard(guildId);
  const input = (id, label, value) =>
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId(id)
        .setLabel(label)
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(60)
        .setValue(value)
        .setPlaceholder("비우면 기본 문구"),
    );
  return new ModalBuilder()
    .setCustomId(`${MODAL_ID}${previewType}`)
    .setTitle("입퇴장 카드 문구")
    .addComponents(
      input("joinTitle", "입장 카드 제목", card.joinTitle),
      input("joinSub", "입장 카드 문구 ({이름} {서버} {인원})", card.joinSub),
      input("leaveTitle", "퇴장 카드 제목", card.leaveTitle),
      input("leaveSub", "퇴장 카드 문구 ({이름} {서버} {인원})", card.leaveSub),
    );
}

async function handleWelcomeCard(interaction) {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: nya("이 설정은 서버 관리 권한이 있는 관리자만 사용할 수 있습니다.") + "\n(오류 코드: AUTH-001)",
      ephemeral: true,
    });
    return;
  }
  const id = interaction.customId;
  const guildId = interaction.guild.id;

  if (id === BACK_ID) {
    const { buildWelcomeEmbed, buildWelcomeRows } = require("../commands/welcome");
    await interaction.update({ content: null, embeds: [buildWelcomeEmbed(guildId)], components: buildWelcomeRows(guildId), files: [], attachments: [] });
    return;
  }

  // 카드를 그리는 데 시간이 조금 걸려서 먼저 응답을 미뤄 둔다
  const render = async (previewType) => {
    try {
      await interaction.editReply({ ...(await buildCardView(interaction, previewType)), attachments: [] });
    } catch (err) {
      console.error("[입퇴장 카드] 미리보기 실패:", err?.message ?? err);
      await interaction
        .followUp({ content: nya("카드 미리보기를 만들지 못했습니다. 잠시 후 다시 시도해주세요.") + "\n(오류 코드: WELCOME-001)", ephemeral: true })
        .catch(() => {});
    }
  };

  if (id.startsWith(VIEW_PREFIX)) {
    await interaction.deferUpdate();
    await render(id.slice(VIEW_PREFIX.length) === "leave" ? "leave" : "join");
    return;
  }
  if (id.startsWith(THEME_ID)) {
    setWelcomeCard(guildId, { theme: interaction.values?.[0] });
    await interaction.deferUpdate();
    await render(id.slice(THEME_ID.length) === "leave" ? "leave" : "join");
    return;
  }
  if (id.startsWith(TEXT_ID)) {
    await interaction.showModal(buildTextModal(guildId, id.slice(TEXT_ID.length)));
    return;
  }
  if (id.startsWith(RESET_ID)) {
    resetWelcomeCard(guildId);
    await interaction.deferUpdate();
    await render(id.slice(RESET_ID.length) === "leave" ? "leave" : "join");
    return;
  }
  if (id.startsWith(MODAL_ID)) {
    const get = (key) => interaction.fields.getTextInputValue(key).trim();
    // 비운 칸은 기본 문구로(null)
    setWelcomeCard(guildId, {
      joinTitle: get("joinTitle") || null,
      joinSub: get("joinSub") || null,
      leaveTitle: get("leaveTitle") || null,
      leaveSub: get("leaveSub") || null,
    });
    await interaction.deferUpdate();
    await render(id.slice(MODAL_ID.length) === "leave" ? "leave" : "join");
  }
}

module.exports = { isWelcomeCardId, handleWelcomeCard, buildCardView, VIEW_PREFIX };
