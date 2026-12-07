// /입퇴장 → 「🎨 카드 꾸미기」 화면: 테마 고르기, 카드 문구 설정, 입장·퇴장 미리보기, 기본값으로, 돌아가기
// 테마는 크림만 무료, 벚꽃 핑크·밤하늘·민트와 움직이는 GIF 템플릿 4가지는 「입퇴장카드」 유료 이용권(구글 시트 「유료이용권」 탭, premium.js)이 있어야 고를 수 있다.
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
const { THEMES, isPremiumTheme } = require("./welcomeCard");
const { checkWelcomeCardPass, PREMIUM_APPLY_URL, PREMIUM_APPLY_LINK } = require("./premium");

const labelsOf = (filter) =>
  Object.values(THEMES)
    .filter(filter)
    .map((t) => t.label)
    .join("·");
// 「벚꽃 핑크·밤하늘·민트 테마와 움직이는 GIF 템플릿(벚꽃 흩날림·…)」
const PREMIUM_THEMES_TEXT = `${labelsOf((t) => t.premium && !t.animated)} 테마와 움직이는 GIF 템플릿(${labelsOf((t) => t.animated)})`;
const themeName = (t) => (t ? `${t.label}${t.animated ? " (GIF)" : ""}` : "크림(기본)");

function passText(pass) {
  if (!pass) return "확인하지 못했어요 (오류 코드: PREMIUM-001)";
  if (pass.active) return pass.permanent ? "✅ 이용 중 · 영구 이용권" : `✅ 이용 중 · ${pass.endDate}까지`;
  return `🔒 이용권 없음${pass.endDate ? ` (${pass.endDate}에 끝남)` : ""}\n-# 이용 신청은 ${PREMIUM_APPLY_LINK}에서`;
}

// 유료 테마 이용권을 시트에서 새로 읽는다(못 읽으면 null)
async function loadPass(guildId) {
  try {
    return await checkWelcomeCardPass(guildId);
  } catch (err) {
    console.error("[입퇴장 카드] 이용권 조회 실패:", err?.message ?? err);
    return null;
  }
}
const { buildWelcomeCardFile } = require("./welcomeMessage");

const PREFIX = "welcome-card";
const VIEW_PREFIX = "welcome-card:view:"; // + join|leave(미리보기 종류)
const THEME_ID = "welcome-card:theme:"; // + join|leave
const TEXT_ID = "welcome-card:text:";
const RESET_ID = "welcome-card:reset:";
const BACK_ID = "welcome-card:back";
const MODAL_ID = "welcome-card:modal:";
const previewFileName = (ext) => `welcome-card-preview.${ext}`;

const isWelcomeCardId = (id) => typeof id === "string" && id.startsWith(PREFIX);

async function buildCardView(interaction, previewType = "join") {
  const guild = interaction.guild;
  const card = getWelcomeCard(guild.id);
  const options = getWelcomeOptions(guild.id);
  const member = interaction.member?.displayAvatarURL ? interaction.member : null;
  const user = interaction.user;
  const pass = await loadPass(guild.id);
  const locked = isPremiumTheme(card.theme) && pass && !pass.active;
  // 실제 알림과 같은 카드(입퇴장 문구·켜 둔 정보 포함), 왼쪽 위에 「미리보기」
  const { buffer, ext } = await buildWelcomeCardFile({ guild, user, member, type: previewType, tag: "미리보기" });
  const previewFile = previewFileName(ext);

  const embed = new EmbedBuilder()
    .setTitle("🎨 입퇴장 카드 꾸미기")
    .setDescription(
      [
        nya("카드를 켜면 입퇴장 알림이 글·임베드 없이 이미지 카드 한 장으로 나갑니다(입퇴장 문구와 켜 둔 정보도 카드 안에 들어갑니다)"),
        nya("여기서는 카드의 테마와 제목·문구를 바꿀 수 있습니다"),
        nya(`크림 테마는 무료이고, ${PREMIUM_THEMES_TEXT}은 「입퇴장카드」 유료 이용권이 있는 서버에서 쓸 수 있습니다`),
        nya("GIF 템플릿은 꽃잎·눈·색종이·별이 움직이는 카드로 나갑니다(그리는 데 몇 초 걸릴 수 있습니다)"),
        nya("카드 문구에는 {이름}(서버 닉네임), {서버}, {인원}(현재 인원)을 넣을 수 있습니다"),
        `입장 카드: **${options.joinCard ? "켜짐" : "꺼짐"}** · 퇴장 카드: **${options.leaveCard ? "켜짐" : "꺼짐"}** (켜고 끄기는 /입퇴장 첫 화면)`,
        `-# 아래는 ${previewType === "join" ? "입장" : "퇴장"} 카드 미리보기예요(내 프로필로 그림)`,
      ].join("\n"),
    )
    .addFields(
      {
        name: "테마",
        value: `${themeName(THEMES[card.theme])}${locked ? "\n-# 이용권이 없어 지금은 크림으로 나가요" : ""}`,
        inline: true,
      },
      { name: "입장 제목 · 작은 문구", value: `${card.joinTitle}\n${card.joinSub || "(작은 문구 없음)"}`, inline: true },
      { name: "퇴장 제목 · 작은 문구", value: `${card.leaveTitle}\n${card.leaveSub || "(작은 문구 없음)"}`, inline: true },
      { name: "💎 유료 테마 이용권 (입퇴장카드)", value: passText(pass) },
    )
    .setImage(`attachment://${previewFile}`)
    .setColor(0xe1aa74);

  const themeRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${THEME_ID}${previewType}`)
      .setPlaceholder("카드 테마 고르기")
      .addOptions(
        Object.entries(THEMES).map(([value, t]) => ({
          label: t.animated ? `💎 GIF · ${t.label}` : t.premium ? `💎 ${t.label}` : `${t.label} · 무료`,
          description: t.premium
            ? `${t.animated ? "움직이는 GIF 카드 · " : ""}${pass?.active ? "유료 (이용 중)" : "「입퇴장카드」 유료 이용권이 있어야 써요"}`
            : "누구나 쓸 수 있어요",
          value,
          default: value === card.theme,
        })),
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
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("💎 이용권 신청").setURL(PREMIUM_APPLY_URL),
  );

  return {
    content: null,
    embeds: [embed],
    components: [themeRow, buttonRow],
    files: [new AttachmentBuilder(buffer, { name: previewFile })],
  };
}

function buildTextModal(guildId, previewType) {
  const card = getWelcomeCard(guildId);
  const input = (id, label, value, placeholder) => {
    const field = new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setMaxLength(60)
      .setPlaceholder(placeholder);
    if (value) field.setValue(value);
    return new ActionRowBuilder().addComponents(field);
  };
  return new ModalBuilder()
    .setCustomId(`${MODAL_ID}${previewType}`)
    .setTitle("입퇴장 카드 문구")
    .addComponents(
      input("joinTitle", "입장 카드 제목", card.joinTitle, "비우면 기본 제목(환영해요!)"),
      input("joinSub", "입장 카드 작은 문구 (선택, {이름} {서버} {인원})", card.joinSub, "비우면 안 넣어요"),
      input("leaveTitle", "퇴장 카드 제목", card.leaveTitle, "비우면 기본 제목(안녕히 가세요)"),
      input("leaveSub", "퇴장 카드 작은 문구 (선택, {이름} {서버} {인원})", card.leaveSub, "비우면 안 넣어요"),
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
    const theme = interaction.values?.[0];
    const previewType = id.slice(THEME_ID.length) === "leave" ? "leave" : "join";
    await interaction.deferUpdate();
    if (isPremiumTheme(theme)) {
      const pass = await loadPass(guildId);
      if (!pass?.active) {
        const content = pass
          ? nya(`${PREMIUM_THEMES_TEXT}은 「입퇴장카드」 유료 이용권이 있는 서버에서만 쓸 수 있습니다. 이용 신청은 ${PREMIUM_APPLY_LINK}에서 해 주세요`) +
            "\n(오류 코드: WELCOME-003)"
          : nya("유료 이용권 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요") + "\n(오류 코드: PREMIUM-001)";
        await interaction.followUp({ content, ephemeral: true }).catch(() => {});
        await render(previewType);
        return;
      }
    }
    setWelcomeCard(guildId, { theme });
    await render(previewType);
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
