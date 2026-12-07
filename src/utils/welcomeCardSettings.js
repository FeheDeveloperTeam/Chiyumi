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
const { checkWelcomeCardPass, PREMIUM_APPLY_URL } = require("./premium");

const themeName = (t) => (t ? `${t.label}${t.animated ? " (GIF)" : ""}` : "크림(기본)");

function passText(pass) {
  if (!pass) return "확인하지 못했어요 (오류 코드: PREMIUM-001)";
  if (pass.active) return pass.permanent ? "✅ 이용 중 · 영구 이용권" : `✅ 이용 중 · ${pass.endDate}까지`;
  // 신청은 아래 「💎 이용권 신청」 버튼으로 따로 안내한다
  return `🔒 이용권 없음${pass.endDate ? ` (${pass.endDate}에 끝남)` : ""}`;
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

  // 설명은 짧게: 한 줄 안내 + 작은 글씨 두 줄. 카드를 안 쓰는 중이면 그 사실만 눈에 띄게 알려 준다
  const cardOff = !options.joinCard && !options.leaveCard;
  const embed = new EmbedBuilder()
    .setTitle("🎨 입퇴장 카드 꾸미기")
    .setDescription(
      [
        nya("카드의 테마와 문구를 고릅니다"),
        cardOff ? "⚠️ 지금은 **💬 글로 보내는 중**이에요. /입퇴장 첫 화면에서 「🖼️ 이미지 카드로 보내기」를 눌러야 카드가 나가요." : null,
        "-# 크림은 무료 · 💎 유료 테마와 움직이는 GIF 템플릿은 「입퇴장카드」 이용권이 있어야 해요",
        "-# 카드 문구에는 {이름} {서버} {인원}을 넣을 수 있어요",
        `-# 아래는 ${previewType === "join" ? "입장" : "퇴장"} 카드 미리보기예요(내 프로필로 그림)`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .addFields(
      {
        name: "테마",
        value: `${themeName(THEMES[card.theme])}${locked ? "\n-# 이용권이 없어 지금은 크림으로 나가요" : ""}`,
        inline: true,
      },
      { name: "💎 유료 테마", value: passText(pass), inline: true },
      {
        name: "카드 제목",
        value: `입장 「${card.joinTitle}」${card.joinSub ? ` · ${card.joinSub}` : ""}\n퇴장 「${card.leaveTitle}」${card.leaveSub ? ` · ${card.leaveSub}` : ""}`,
      },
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
    // 이용 중이면 「이용 중」 표시(누를 수 없음), 아니면 신청 링크
    pass?.active
      ? new ButtonBuilder().setCustomId(`${PREFIX}:pass-on`).setLabel("💎 이용 중").setStyle(ButtonStyle.Success).setDisabled(true)
      : new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("💎 이용권 신청").setURL(PREMIUM_APPLY_URL),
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
    const { buildWelcomeView } = require("../commands/welcome");
    await interaction.update({ ...(await buildWelcomeView(guildId)), files: [], attachments: [] });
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
        const t = THEMES[theme];
        const notice = pass
          ? {
              content:
                nya(`${t?.label ?? "이"}${t?.animated ? " GIF 템플릿" : " 테마"}은 「입퇴장카드」 유료 이용권이 있는 서버에서만 쓸 수 있습니다`) +
                "\n(오류 코드: WELCOME-003)",
              components: [
                new ActionRowBuilder().addComponents(
                  new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("💎 이용권 신청").setURL(PREMIUM_APPLY_URL),
                ),
              ],
            }
          : { content: nya("유료 이용권 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요") + "\n(오류 코드: PREMIUM-001)" };
        await interaction.followUp({ ...notice, ephemeral: true }).catch(() => {});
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
