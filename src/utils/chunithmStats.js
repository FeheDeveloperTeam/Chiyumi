// /전적검색 → 아케이드 게임(SEGA) → 츄니즘: ChuniSupport(chunisupport.net) 기록.
//   처음엔 ChuniSupport 유저명 입력 창 → 연결하면 요약 카드 → 「베스트 30」·「신곡 20」 목록 카드 → 곡 상세 → 채널에 공유.
//   카드는 arcadeCard.js가 그린다(레이팅 틀은 구간마다 다른 치유미 자체 디자인, 자켓·게임 그림은 쓰지 않음).
// 화면 부품과 이전 메시지 정리는 statsUi.js를 다른 전적검색과 함께 쓴다.
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require("discord.js");
const { nya } = require("./nya");
const { createSession, getSession } = require("./statsSession");
const { renderSummary, renderFrame, plateOf, nextStepText } = require("./arcadeCard");
const { ChunisupportError, isChunisupportConfigured, getPlayer, getRatingFrames, parseUsername, profileUrl, GUIDE_URL } = require("./chunisupport");
const { chunisupportLinks } = require("./gameLinks");
const { relativeTime, buildMatchPicker, buildDetailNavRow, deleteGamePicker, rememberStatsMessage } = require("./statsUi");

const CHU_MODAL_ID = "stats-modal-chu";
const CHU_PREFIX = "stats-chu"; // 아래 버튼·드롭다운 ID는 모두 이걸로 시작한다
const VIEW_PREFIX = "stats-chuview:";
const PICK_PREFIX = "stats-chupick:";
const DETAIL_PREFIX = "stats-chudetail:";
const BACK_PREFIX = "stats-chuback:";
const SHARE_PREFIX = "stats-chushare:";
const USER_ID = "stats-chuuser";
const REFRESH_ID = "stats-churefresh";
const RELINK_ID = "stats-chulink";
const UNLINK_ID = "stats-chuunlink";
const COLOR = 0xf2b632;
const MANUAL_REFRESH_GAP_MS = 60_000;

const FRAME_NAME = { best: "베스트 30", new: "신곡 20" };
const FRAME_BUTTON = { best: "📋 베스트 30 (이전 버전)", new: "📋 신곡 20 (최신 버전)" };
const DIFF_SHORT = { BASIC: "BAS", ADVANCED: "ADV", EXPERT: "EXP", MASTER: "MAS", ULTIMA: "ULT" };
const DIFF_COLOR = { BASIC: "#3fbf5a", ADVANCED: "#ff9a1a", EXPERT: "#ff4a5a", MASTER: "#a24cf0", ULTIMA: "#c7c9d9" };
const GRADES = [[1_009_000, "SSS+"], [1_007_500, "SSS"], [1_005_000, "SS+"], [1_000_000, "SS"], [990_000, "S+"], [975_000, "S"], [950_000, "AAA"], [925_000, "AA"], [900_000, "A"], [800_000, "BBB"], [700_000, "BB"], [600_000, "B"], [500_000, "C"], [0, "D"]];
const COMBO = { "FULL COMBO": { text: "FC", color: "#3ccf6e" }, "ALL JUSTICE": { text: "AJ", color: "#ffb300" }, "ALL JUSTICE CRITICAL": { text: "AJC", color: "rainbow" } };
const CLEAR = {
  FAILED: { text: "FAILED", color: "#4a4f60", fg: "#f2f3f7" },
  HARD: { text: "HARD", color: "#ff8c42" },
  BRAVE: { text: "BRAVE", color: "#e0457b", fg: "#ffffff" },
  ABSOLUTE: { text: "ABSOLUTE", color: "#7b5cff", fg: "#ffffff" },
  CATASTROPHY: { text: "CATASTROPHY", color: "#1b1b22", fg: "#ffd86b" },
};
const CLASS_EMBLEM = { 1: "I", 2: "II", 3: "III", 4: "IV", 5: "V", inf: "∞" };
const HONOR_TIER = { normal: "NORMAL", bronze: "BRONZE", silver: "SILVER", gold: "GOLD", platina: "PLATINA", rainbow: "RAINBOW" };
// 레이팅 틀(츄니즘 구간). 높은 구간부터.
const CHUNI_PLATES = [
  { min: 17, name: "무지개(극)", kind: "rainbowEx" },
  { min: 16, name: "무지개", kind: "rainbow" },
  { min: 15.25, name: "백금", kind: "metal", colors: ["#f4fbff", "#b9dcf2", "#eef8ff", "#8fb8d6"], edge: "#e6f6ff", text: "#123047" },
  { min: 14.5, name: "금", kind: "metal", colors: ["#fff3b0", "#e6b422", "#fff0a0", "#b8860b"], edge: "#fff6c8", text: "#3d2a00" },
  { min: 13.25, name: "은", kind: "metal", colors: ["#f7f9fc", "#b8c0cc", "#eef1f6", "#8e97a6"], edge: "#ffffff", text: "#1f2733" },
  { min: 12, name: "동", kind: "metal", colors: ["#f3c49a", "#b46a3c", "#e8b183", "#7d4320"], edge: "#ffd8b5", text: "#2e1406" },
  { min: 10, name: "보라", kind: "flat", colors: ["#c48bff", "#7b3fe0"], text: "#ffffff" },
  { min: 7, name: "빨강", kind: "flat", colors: ["#ff8a8a", "#e0303f"], text: "#ffffff" },
  { min: 4, name: "주황", kind: "flat", colors: ["#ffc27a", "#f08a00"], text: "#3a2200" },
  { min: 0, name: "초록", kind: "flat", colors: ["#8cf0a8", "#22a64a"], text: "#ffffff" },
];
const SOURCE = "ChuniSupport(chunisupport.net)";

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const r2 = (v) => (Math.floor((v ?? 0) * 100) / 100).toFixed(2); // 츄니즘 레이팅은 소수 둘째 자리 버림
const num = (v) => Number(v ?? 0).toLocaleString("ko-KR");
const errorCode = (error) => (error instanceof ChunisupportError ? error.code : "STATS-003");
const errorText = (error) => (error instanceof ChunisupportError ? error.message : "기록을 불러오는 중 오류가 발생했습니다.");
const failMessage = (error) => `${nya(errorText(error))}\n(오류 코드: ${errorCode(error)})`;
const EXPIRED = () => nya("전적 정보가 만료되었습니다. 다시 검색해주세요.") + "\n(오류 코드: STATS-004)";
// 치유미 말투(냥체): 문장 한 줄마다 nya(). 빈 줄·주소가 든 줄·오류 코드 줄은 그대로 둔다.
const nyaLines = (text) =>
  text
    .split("\n")
    .map((line) => (!line.trim() || /https?:\/\//.test(line) || line.startsWith("(오류") ? line : nya(line)))
    .join("\n");

// ---- ChuniSupport 기록 → 화면용
function toEntries(frames) {
  const conv = (frame) => (r, i) => {
    const combo = COMBO[r.combo_lamp];
    const clear = r.clear_lamp && r.clear_lamp !== "CLEAR" ? CLEAR[r.clear_lamp] : null;
    const chain = r.full_chain ? { text: /PLATINUM/i.test(r.full_chain) ? "CHAIN+" : "CHAIN", color: "#bfe6ff" } : null;
    return {
      frame,
      rank: i + 1,
      title: r.title || "알 수 없는 곡",
      artist: r.artist || "",
      diffKey: r.difficulty,
      diff: DIFF_SHORT[r.difficulty] ?? r.difficulty,
      constant: typeof r.const === "number" ? r.const : null,
      estimated: Boolean(r.is_const_unknown),
      score: r.score ?? 0,
      grade: GRADES.find(([min]) => (r.score ?? 0) >= min)?.[1] ?? "D",
      rating: r.rating ?? 0,
      overpower: r.overpower,
      overpowerPercent: r.overpower_percent,
      comboText: combo?.text ?? "",
      clearText: clear?.text ?? (r.clear_lamp === "CLEAR" ? "CLEAR" : ""),
      badges: [combo, clear, chain].filter(Boolean),
    };
  };
  return [...(frames.best || []).map(conv("best")), ...(frames.new || []).map(conv("new"))];
}

const levelText = (e) => `${e.diff} ${e.constant != null ? e.constant.toFixed(1) : "?"}${e.estimated ? "?" : ""}`;
const scoreText = (e) => [num(e.score), e.grade, e.comboText, e.clearText && e.clearText !== "CLEAR" ? e.clearText : ""].filter(Boolean).join(" ");
const frameOrder = (session, frame) => session.entries.map((e, i) => (e.frame === frame ? i : -1)).filter((i) => i >= 0);

// ---- 카드
function summaryCard(session) {
  const p = session.player;
  const fr = session.frames;
  const rating = fr.rating ?? p.rating ?? 0;
  const best = session.entries.filter((e) => e.frame === "best");
  const fresh = session.entries.filter((e) => e.frame === "new");
  const all = [...best, ...fresh];
  const minOf = (list) => (list.length ? r2(Math.min(...list.map((e) => e.rating))) : "-");
  const count = (fn) => all.filter(fn).length;
  const honor = (p.honors || []).find((h) => h.slot === 1) ?? p.honors?.[0];
  const op = p.official_overpower_percent ?? p.overpower_percent;
  return renderSummary({
    gameLabel: "CHUNITHM",
    accent: "#f2b632",
    name: String(p.name || session.username).normalize("NFKC"),
    title: honor?.name ? { text: honor.name, tier: HONOR_TIER[honor.type_name] ?? "NORMAL" } : null,
    chips: [p.level != null ? `Lv.${p.level}` : null, CLASS_EMBLEM[p.class_emblem] ? `클래스 ${CLASS_EMBLEM[p.class_emblem]}` : null, op != null ? `OP ${Number(op).toFixed(2)}%` : null].filter(Boolean),
    meta: [p.last_played_at ? `마지막 플레이 ${relativeTime(p.last_played_at)}` : "", fr.meta?.updated_at ? `${relativeTime(fr.meta.updated_at)} 갱신` : ""].filter(Boolean).join("  ·  "),
    plate: plateOf(CHUNI_PLATES, rating),
    ratingText: r2(rating),
    nextText: nextStepText(CHUNI_PLATES, rating, (v) => v.toFixed(2)),
    tiles: [
      { label: `베스트 ${best.length}곡 (이전 버전) 평균`, value: r2(fr.best_average), sub: `대상곡 최저 레이트 ${minOf(best)}` },
      { label: `신곡 ${fresh.length}곡 (최신 버전) 평균`, value: r2(fr.new_average), sub: `대상곡 최저 레이트 ${minOf(fresh)}` },
      { label: "대상곡 SSS+", value: `${count((e) => e.grade === "SSS+")} / ${all.length}`, sub: `SSS 이상 ${count((e) => e.grade.startsWith("SSS"))}곡` },
      { label: "대상곡 AJ · FC", value: `${count((e) => e.comboText.startsWith("AJ"))} · ${count((e) => e.comboText !== "")}`, sub: "AJ 곡 · FC 이상 곡" },
    ],
    source: SOURCE,
    footerRight: `Chiyumi · ChuniSupport @${session.username}`,
  });
}

function frameCard(session, frame) {
  const rating = session.frames.rating ?? session.player.rating ?? 0;
  const list = session.entries.filter((e) => e.frame === frame);
  const avg = frame === "best" ? session.frames.best_average : session.frames.new_average;
  return renderFrame({
    heading: frame === "best" ? `베스트 ${list.length} · 이전 버전 레이팅 대상곡` : `신곡 ${list.length} · 최신 버전 레이팅 대상곡`,
    subtitle: `${String(session.player.name || session.username).normalize("NFKC")} · 평균 ${r2(avg)} · ? = 상수 미확정`,
    cells: list.map((e) => ({
      color: DIFF_COLOR[e.diffKey],
      rank: e.rank,
      ratingText: r2(e.rating),
      title: e.title,
      diffLabel: levelText(e),
      scoreText: num(e.score),
      grade: e.grade,
      badges: e.badges,
    })),
    plate: plateOf(CHUNI_PLATES, rating),
    ratingText: r2(rating),
    source: SOURCE,
    footerRight: `Chiyumi · ChuniSupport @${session.username}`,
  });
}

const cardName = (kind) => `chunithm-${kind}.png`;
function cardFile(session, kind) {
  if (!session.cards[kind]) session.cards[kind] = kind === "summary" ? summaryCard(session) : frameCard(session, kind);
  return new AttachmentBuilder(session.cards[kind], { name: cardName(kind) });
}

// 베스트·신곡이 무슨 뜻인지 화면마다 짧게 적어 둔다.
const CARD_HELP = {
  summary: [
    "레이팅은 **베스트 30곡**과 **신곡 20곡**, 모두 50곡의 레이트 평균이에요.",
    "📋 **베스트 30**은 이전 버전 곡 중 레이트가 높은 30곡이에요.",
    "📋 **신곡 20**은 지금 버전(최신)에 나온 곡 중 레이트가 높은 20곡이에요.",
    "아래 버튼을 누르면 곡 목록을 볼 수 있어요.",
  ].join("\n"),
  best: ["이전 버전 곡 중 레이트가 높은 **30곡**이에요.", "이 곡들이 레이팅 평균에 들어가요.", "곡을 고르면 자세히 볼 수 있어요."].join("\n"),
  new: ["지금 버전(최신)에 나온 곡 중 레이트가 높은 **20곡**이에요.", "이 곡들이 레이팅 평균에 들어가요.", "곡을 고르면 자세히 볼 수 있어요."].join("\n"),
};

function cardEmbed(session, kind, { help = true } = {}) {
  const embed = new EmbedBuilder()
    .setAuthor({ name: `츄니즘 · ${session.ownerName}`, url: profileUrl(session.username) })
    .setColor(COLOR)
    .setImage(`attachment://${cardName(kind)}`);
  if (help) embed.setDescription(nyaLines(CARD_HELP[kind]));
  return embed;
}

const viewButton = (sessionId, kind, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(`${VIEW_PREFIX}${sessionId}:${kind}`).setLabel(label).setStyle(style);
const shareButton = (sessionId, kind, label = "📢 채널에 공유") =>
  new ButtonBuilder().setCustomId(`${SHARE_PREFIX}${sessionId}:${kind}`).setLabel(label).setStyle(ButtonStyle.Success);
const memberRow = () =>
  new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder().setCustomId(USER_ID).setPlaceholder("👥 다른 멤버의 기록 보기").setMinValues(1).setMaxValues(1),
  );

function manageRow(session) {
  return new ActionRowBuilder().addComponents(
    session.isOwn
      ? [
          new ButtonBuilder().setLabel("ChuniSupport 기록 올리는 방법").setStyle(ButtonStyle.Link).setURL(GUIDE_URL),
          new ButtonBuilder().setCustomId(RELINK_ID).setLabel("✏️ 유저명 바꾸기").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId(UNLINK_ID).setLabel("🔌 연결 해제").setStyle(ButtonStyle.Danger),
        ]
      : [new ButtonBuilder().setLabel("ChuniSupport 프로필").setStyle(ButtonStyle.Link).setURL(profileUrl(session.username))],
  );
}

// ---- 화면
function buildSummaryView(sessionId, session) {
  session.view = "summary";
  const main = [viewButton(sessionId, "best", FRAME_BUTTON.best, ButtonStyle.Primary), viewButton(sessionId, "new", FRAME_BUTTON.new, ButtonStyle.Primary), shareButton(sessionId, "summary")];
  if (session.isOwn) main.push(new ButtonBuilder().setCustomId(REFRESH_ID).setLabel("🔄 새로고침").setStyle(ButtonStyle.Secondary));
  return {
    content: null, // 연결 안내 같은 이전 글을 지운다(수정할 때 content를 빼면 디스코드가 그대로 둠)
    embeds: [cardEmbed(session, "summary")],
    files: [cardFile(session, "summary")],
    attachments: [],
    components: [new ActionRowBuilder().addComponents(main), memberRow(), manageRow(session)],
  };
}

function buildFrameView(sessionId, session, frame) {
  session.view = frame;
  const order = frameOrder(session, frame);
  const items = (indices) =>
    indices.map((i) => {
      const e = session.entries[i];
      return { index: i, label: `${e.rank}. ${e.title}`, description: `${levelText(e)} · ${scoreText(e)} · 레이트 ${r2(e.rating)}` };
    });
  const pickers = [
    order.length ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:${frame}1`, items(order.slice(0, 25)), `🔎 ${FRAME_NAME[frame]} 중 자세히 볼 곡${order.length > 25 ? " (1~25위)" : ""}`) : null,
    order.length > 25 ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:${frame}2`, items(order.slice(25)), `🔎 ${FRAME_NAME[frame]} 중 자세히 볼 곡 (26~${order.length}위)`) : null,
  ].filter(Boolean);
  const other = frame === "best" ? "new" : "best";
  return {
    content: null,
    embeds: [cardEmbed(session, frame)],
    files: [cardFile(session, frame)],
    attachments: [],
    components: [
      ...pickers,
      new ActionRowBuilder().addComponents(viewButton(sessionId, "summary", "◀ 요약으로"), viewButton(sessionId, other, FRAME_BUTTON[other]), shareButton(sessionId, frame, "📢 이 목록 공유")),
    ],
  };
}

function buildDetailEmbed(session, e) {
  const fields = [
    { name: "난이도", value: `${e.diffKey}${e.constant != null ? ` (상수 ${e.constant.toFixed(1)}${e.estimated ? ", 미확정" : ""})` : ""}`, inline: true },
    { name: "점수", value: `**${num(e.score)} ${e.grade}**`, inline: true },
    { name: "레이트", value: r2(e.rating), inline: true },
  ];
  const lamps = e.badges.map((b) => b.text).join(" · ");
  if (lamps) fields.push({ name: "램프", value: lamps, inline: true });
  if (e.overpower != null) {
    fields.push({ name: "OVER POWER", value: `${Number(e.overpower).toFixed(2)}${e.overpowerPercent != null ? ` (${Number(e.overpowerPercent).toFixed(2)}%)` : ""}`, inline: true });
  }
  const embed = new EmbedBuilder()
    .setAuthor({ name: `${String(session.player.name || session.username).normalize("NFKC")} · 츄니즘` })
    .setTitle(clip(e.title, 256))
    .setColor(COLOR)
    .setDescription(`${FRAME_NAME[e.frame]} 레이팅 대상곡 ${e.rank}위${e.artist ? ` · ${clip(e.artist, 120)}` : ""}`)
    .addFields(fields)
    .setFooter({ text: "ChuniSupport 제공 · SEGA와 무관한 비공식 기능" });
  return embed;
}

function buildDetailView(sessionId, session, index) {
  return {
    content: null,
    embeds: [buildDetailEmbed(session, session.entries[index])],
    files: [],
    attachments: [],
    components: [
      buildDetailNavRow({
        navPrefix: DETAIL_PREFIX,
        backId: `${BACK_PREFIX}${sessionId}`,
        sharePrefix: SHARE_PREFIX,
        sessionId,
        order: frameOrder(session, session.entries[index].frame),
        index,
        unit: "곡",
      }),
    ],
  };
}

const errorRows = (isOwn, username) => [memberRow(), manageRow({ isOwn, username })];

async function buildPlayerView(username, { ownerName, isOwn, force = false, notice = null }) {
  const { rating, player } = await getPlayer(username, { force });
  const session = { kind: "chunithm", username, ownerName, isOwn, player, frames: rating, entries: toEntries(rating), cards: {}, view: "summary" };
  const sessionId = createSession(session);
  return { ...buildSummaryView(sessionId, session), content: notice };
}

const displayName = (interaction) => interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

function showLinkModal(interaction) {
  const modal = new ModalBuilder().setCustomId(CHU_MODAL_ID).setTitle("츄니즘 · ChuniSupport 연결");
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("username")
        .setLabel("ChuniSupport 유저명 또는 프로필 주소")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("예: chunisupport.net/users/유저명 (프로필이 공개여야 해요)")
        .setMaxLength(120)
        .setRequired(true),
    ),
  );
  return interaction.showModal(modal);
}

// 게임 버튼(츄니즘): 연결 안 했으면 유저명 입력 창, 했으면 내 기록.
async function handleChunithmButton(interaction) {
  if (!isChunisupportConfigured()) {
    await interaction.reply({ content: nya("츄니즘 전적 검색은 아직 준비 중입니다.") + "\n(오류 코드: STATS-007)", ephemeral: true });
    return;
  }
  const username = chunisupportLinks.getLinked(interaction.user.id);
  if (!username) {
    await showLinkModal(interaction);
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  try {
    await interaction.editReply(await buildPlayerView(username, { ownerName: displayName(interaction), isOwn: true }));
  } catch (error) {
    await interaction.editReply({ content: failMessage(error), embeds: [], components: errorRows(true, username) });
  }
  rememberStatsMessage(interaction);
}

// 유저명 입력 창 제출: 유저가 있고 공개인지 확인 → 저장 → 바로 기록을 보여 준다.
async function handleChunithmModal(interaction) {
  const username = parseUsername(interaction.fields.getTextInputValue("username"));
  const guide = `\nChuniSupport에 구글 계정으로 가입하고 북마클릿으로 기록을 한 번 올린 뒤, 프로필 주소의 유저명을 넣어 주세요: <${GUIDE_URL}>`;
  if (!username) {
    await interaction.reply({
      content: nya("ChuniSupport 유저명 형식이 올바르지 않습니다(영문 소문자·숫자·밑줄 5~50자).") + guide + "\n(오류 코드: STATS-012)",
      ephemeral: true,
    });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  try {
    await getRatingFrames(username, true); // 있는지·공개인지 확인
  } catch (error) {
    await interaction.editReply(`${nya(errorText(error))}${errorCode(error) === "STATS-012" ? guide : ""}\n(오류 코드: ${errorCode(error)})`);
    return;
  }
  try {
    await chunisupportLinks.saveLink({ id: interaction.user.id, name: displayName(interaction) }, username);
  } catch (error) {
    console.error("[ChuniSupport 연결 저장]", error.message);
    await interaction.editReply(nya("연결 정보를 저장하지 못했습니다. 잠시 후 다시 시도해주세요.") + "\n(오류 코드: STATS-003)");
    return;
  }
  try {
    await interaction.editReply(
      await buildPlayerView(username, {
        ownerName: displayName(interaction),
        isOwn: true,
        force: true,
        notice: nyaLines(`✅ ChuniSupport 「${username}」을(를) 연결했어요.\nChuniSupport에 기록을 새로 올리면 여기에도 반영돼요.`),
      }),
    );
  } catch (error) {
    await interaction.editReply({ content: failMessage(error), embeds: [], components: errorRows(true, username) });
  }
  rememberStatsMessage(interaction);
}

// ---- 버튼·드롭다운 (처리했으면 true)
const lastRefresh = new Map(); // userId → ms

async function handleChunithmComponent(interaction) {
  const id = interaction.customId;
  if (!id.startsWith(CHU_PREFIX)) return false;

  if (id === RELINK_ID) {
    await showLinkModal(interaction);
    return true;
  }

  if (id === UNLINK_ID) {
    await interaction.deferUpdate();
    await chunisupportLinks.removeLink(interaction.user.id);
    await interaction.editReply({
      content: nyaLines("ChuniSupport 연결을 끊고 저장된 연결 정보를 지웠습니다.\n다시 보려면 /전적검색 → 아케이드 게임 → 츄니즘에서 다시 연결해 주세요."),
      embeds: [],
      components: [],
    });
    return true;
  }

  if (id === REFRESH_ID) {
    const username = chunisupportLinks.getLinked(interaction.user.id);
    await interaction.deferUpdate();
    if (!username) {
      await interaction.editReply({ content: nya("ChuniSupport가 연결되어 있지 않습니다."), embeds: [], components: [] });
      return true;
    }
    // ChuniSupport 이용 한도(15분 150회)를 아끼려고 새로고침은 1분에 한 번만 받는다.
    const allowed = Date.now() - (lastRefresh.get(interaction.user.id) ?? 0) >= MANUAL_REFRESH_GAP_MS;
    if (allowed) lastRefresh.set(interaction.user.id, Date.now());
    try {
      await interaction.editReply(
        await buildPlayerView(username, {
          ownerName: displayName(interaction),
          isOwn: true,
          force: allowed,
          notice: allowed ? null : nya("⏳ 새로고침은 1분에 한 번만 할 수 있어요."),
        }),
      );
    } catch (error) {
      await interaction.followUp({ content: failMessage(error), ephemeral: true });
    }
    return true;
  }

  if (id === USER_ID) {
    const targetId = interaction.values?.[0];
    const target = interaction.users?.get(targetId);
    const name = interaction.members?.get(targetId)?.displayName || target?.globalName || target?.username || "그 멤버";
    const username = targetId ? chunisupportLinks.getLinked(targetId) : null;
    if (!username) {
      await interaction.reply({
        content: nyaLines(`${name}님은 ChuniSupport를 연결하지 않았습니다.\n본인이 /전적검색 → 아케이드 게임 → 츄니즘에서 연결하면 볼 수 있어요.\n(오류 코드: STATS-011)`),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return true;
    }
    await interaction.deferUpdate();
    try {
      await interaction.editReply(await buildPlayerView(username, { ownerName: name, isOwn: targetId === interaction.user.id }));
    } catch (error) {
      await interaction.followUp({ content: failMessage(error), ephemeral: true });
    }
    return true;
  }

  const prefix = [VIEW_PREFIX, PICK_PREFIX, DETAIL_PREFIX, BACK_PREFIX, SHARE_PREFIX].find((p) => id.startsWith(p));
  if (!prefix) return false;

  const [sessionId, arg] = id.slice(prefix.length).split(":");
  const session = getSession(sessionId);
  if (!session || session.kind !== "chunithm") {
    await interaction.reply({ content: EXPIRED(), ephemeral: true });
    return true;
  }

  if (prefix === VIEW_PREFIX) {
    await interaction.update(arg === "best" || arg === "new" ? buildFrameView(sessionId, session, arg) : buildSummaryView(sessionId, session));
    return true;
  }
  if (prefix === SHARE_PREFIX && ["summary", "best", "new"].includes(arg)) {
    await interaction.reply({
      content: nya(`📢 <@${interaction.user.id}>님이 공유한 츄니즘 ${arg === "summary" ? "기록" : `${FRAME_NAME[arg]} 레이팅 대상곡`}이에요!`),
      embeds: [cardEmbed(session, arg, { help: false })],
      files: [cardFile(session, arg)],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  if (prefix === BACK_PREFIX) {
    await interaction.update(session.view === "best" || session.view === "new" ? buildFrameView(sessionId, session, session.view) : buildSummaryView(sessionId, session));
    return true;
  }

  const index = Number(prefix === PICK_PREFIX ? interaction.values?.[0] : arg);
  const entry = session.entries[index];
  if (!entry) {
    await interaction.reply({ content: nya("해당 기록을 찾을 수 없습니다.") + "\n(오류 코드: STATS-005)", ephemeral: true });
    return true;
  }
  if (prefix === SHARE_PREFIX) {
    await interaction.reply({
      content: nya(`📢 <@${interaction.user.id}>님이 공유한 츄니즘 기록이에요!`),
      embeds: [buildDetailEmbed(session, entry)],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  await interaction.update(buildDetailView(sessionId, session, index));
  return true;
}

module.exports = {
  CHU_MODAL_ID,
  USER_ID,
  handleChunithmButton,
  handleChunithmModal,
  handleChunithmComponent,
  // 테스트용
  toEntries,
  buildSummaryView,
  buildFrameView,
  buildDetailView,
};
