const { ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, StringSelectMenuBuilder } = require("discord.js");
const { nya } = require("../utils/nya");
const { isValorantConfigured } = require("../utils/valorant");
const { isMaishiftConfigured } = require("../utils/maishift");
const { isChunisupportConfigured } = require("../utils/chunisupport");

// 먼저 드롭다운으로 분야(라이엇 게임즈·아케이드 게임)를 고르면, 같은 메시지에 그 분야의 게임 버튼만 나온다.
// 게임 버튼은 모두 파란색(Primary)으로 통일한다(빨강은 디스코드에서 삭제·위험 뜻이라 쓰지 않음).
const CATEGORY_SELECT_ID = "stats-category";

// 분야마다 게임 버튼. available()이 false인 게임(API 키 없음)은 숨기고, 게임이 하나도 없는 분야도 숨긴다.
const CATEGORIES = [
  {
    id: "riot",
    label: "라이엇 게임즈",
    description: "리그 오브 레전드 · 발로란트",
    emoji: "⚔️",
    games: [
      { id: "lol", label: "리그 오브 레전드", available: () => true },
      { id: "valorant", label: "발로란트", available: isValorantConfigured }, // HenrikDev API 키(HENRIK_API_KEY)가 있어야 함
    ],
  },
  {
    id: "sega",
    label: "아케이드 게임 (SEGA)",
    description: "마이마이 DX (maishift) · 츄니즘 (ChuniSupport)",
    emoji: "🕹️",
    games: [
      { id: "maimaidx", label: "마이마이 DX", available: isMaishiftConfigured }, // maishift API 키(MAISHIFT_API_KEY)가 있어야 함
      { id: "chunithm", label: "츄니즘", available: isChunisupportConfigured }, // ChuniSupport 토큰(CHUNISUPPORT_API_TOKEN)이 있어야 함
    ],
  },
];

const availableCategories = () =>
  CATEGORIES.map((c) => ({ ...c, games: c.games.filter((g) => g.available()) })).filter((c) => c.games.length > 0);

function buildPickerMessage(selectedId) {
  const categories = availableCategories();
  const select = new StringSelectMenuBuilder()
    .setCustomId(CATEGORY_SELECT_ID)
    .setPlaceholder("🎮 게임 분야를 고르세요")
    .addOptions(
      categories.map((c) => ({ label: c.label, description: c.description, value: c.id, emoji: c.emoji, default: c.id === selectedId })),
    );
  const rows = [new ActionRowBuilder().addComponents(select)];
  const selected = categories.find((c) => c.id === selectedId);
  if (selected) {
    rows.push(
      new ActionRowBuilder().addComponents(
        selected.games.map((g) => new ButtonBuilder().setCustomId(`stats-action:${g.id}`).setLabel(g.label).setStyle(ButtonStyle.Primary)),
      ),
    );
  }
  return {
    content: nya(selected ? `${selected.label}에서 어떤 게임의 전적을 검색할까요?` : "어떤 분야의 게임 전적을 검색할까요?"),
    components: rows,
  };
}

// 분야 드롭다운을 고르면 같은 메시지를 그 분야의 게임 버튼으로 바꾼다.
async function handleCategorySelect(interaction) {
  await interaction.update(buildPickerMessage(interaction.values?.[0]));
}

module.exports = {
  category: "정보",
  CATEGORY_SELECT_ID,
  handleCategorySelect,
  data: new SlashCommandBuilder()
    .setName("stats")
    .setNameLocalizations({ ko: "전적검색" })
    .setDescription(nya("게임 전적을 검색합니다"))
    .setDescriptionLocalizations({ ko: nya("게임 전적을 검색합니다") }),

  async execute(interaction) {
    await interaction.reply({ ...buildPickerMessage(null), ephemeral: true });
  },
};
