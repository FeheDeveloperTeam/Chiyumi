// /전적검색 → 아케이드 게임(SEGA) → 마이마이 DX: maishift(maimai.shiftpsh.com) 기록.
//   처음엔 「maishift로 연결」(fehe.dev가 maishift 로그인으로 본인 확인) → 연결하면 레이팅 대상곡(신곡 15·구곡 35) 카드 이미지(arcadeCard.js) → 드롭다운으로 곡 상세(같은 메시지 안에서 전환) → 채널에 공유.
//   아래에서 다른 멤버의 기록을 보거나, 새로고침·연결 해제를 할 수 있다.
// 화면 부품과 이전 메시지 정리는 statsUi.js를 롤·발로란트 전적검색과 함께 쓴다.
const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, UserSelectMenuBuilder } = require("discord.js");
const { renderSummary, renderFrame, plateOf, nextStepText } = require("./arcadeCard");
const { nya } = require("./nya");
const { createSession, getSession } = require("./statsSession");
const { MaishiftError, isMaishiftConfigured, getPlayer, makeLinkUrl, profileUrl, GUIDE_URL } = require("./maishift");
const { maishiftLinks } = require("./gameLinks");
const { loadLinks, removeLink, getLinked: getLinkedHandle } = maishiftLinks;
const { relativeTime, buildMatchPicker, buildDetailNavRow, deleteGamePicker, rememberStatsMessage } = require("./statsUi");

const MAI_PREFIX = "stats-mai"; // 아래 버튼·드롭다운 ID는 모두 이걸로 시작한다
const VIEW_PREFIX = "stats-maiview:"; // 요약·신곡·구곡 화면 바꾸기
const PICK_PREFIX = "stats-maipick:";
const DETAIL_PREFIX = "stats-maidetail:";
const BACK_PREFIX = "stats-maiback:";
const SHARE_PREFIX = "stats-maishare:";
const USER_ID = "stats-maiuser"; // 다른 멤버 고르기
const REFRESH_ID = "stats-mairefresh";
const CHECK_ID = "stats-maicheck"; // 「연결했어요」: 시트를 바로 다시 읽어 연결을 확인
const UNLINK_ID = "stats-maiunlink";
const COLOR = 0x3cc8e6;
const MANUAL_REFRESH_GAP_MS = 60_000;

const DIFF_SHORT = { BASIC: "BAS", ADVANCED: "ADV", EXPERT: "EXP", MASTER: "MAS", RE_MASTER: "Re:MAS" };
const DIFF_LONG = { BASIC: "Basic", ADVANCED: "Advanced", EXPERT: "Expert", MASTER: "Master", RE_MASTER: "Re:Master" };
const COMBO = { PLAYED: "", FULL_COMBO: "FC", FULL_COMBO_PLUS: "FC+", ALL_PERFECT: "AP", ALL_PERFECT_PLUS: "AP+" };
const SYNC = { PLAYED: "", SYNC_PLAY: "SYNC", FULL_SYNC: "FS", FULL_SYNC_PLUS: "FS+", FULL_SYNC_DX: "FDX", FULL_SYNC_DX_PLUS: "FDX+" };
const GRADES = [[100.5, "SSS+"], [100, "SSS"], [99.5, "SS+"], [99, "SS"], [98, "S+"], [97, "S"], [94, "AAA"], [90, "AA"], [80, "A"], [75, "BBB"], [70, "BB"], [60, "B"], [50, "C"], [0, "D"]];

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const errorCode = (error) => (error instanceof MaishiftError ? error.code : "STATS-003");
const errorText = (error) => (error instanceof MaishiftError ? error.message : "기록을 불러오는 중 오류가 발생했습니다.");
const failMessage = (error) => `${nya(errorText(error))}\n(오류 코드: ${errorCode(error)})`;
const EXPIRED = () => nya("전적 정보가 만료되었습니다. 다시 검색해주세요.") + "\n(오류 코드: STATS-004)";

// DX 스코어 별: 최대치 대비 85·90·93·95·97% 이상이면 ★1~5
function dxStars(score, max) {
  if (!max) return "";
  const r = score / max;
  const n = [0.97, 0.95, 0.93, 0.9, 0.85].findIndex((t) => r >= t);
  return n < 0 ? "" : "★".repeat(5 - n);
}

// ---- maishift 기록 → 화면용. frame: new(신곡 15)·old(구곡 35), rank: 그 안의 순위(1부터)
function toEntries(records) {
  const byId = new Map((records.records || []).map((r) => [r.chartId, r]));
  const conv = (frame) => (chartId, i) => {
    const r = byId.get(chartId);
    if (!r) return null;
    const dx = r.type === "DX" ? "DX " : "";
    const achievement = r.achievement / 10000;
    return {
      frame,
      rank: i + 1,
      diffKey: r.difficulty, // 카드 이미지의 난이도 색
      title: r.title || "알 수 없는 곡",
      diff: `${dx}${DIFF_SHORT[r.difficulty] ?? r.difficulty}`,
      difficulty: `${dx}${DIFF_LONG[r.difficulty] ?? r.difficulty}`,
      level: r.level,
      constant: typeof r.internalLevel === "number" ? r.internalLevel / 10 : null,
      estimated: r.ratingAccurate === false,
      achievement,
      grade: GRADES.find(([min]) => achievement >= min)?.[1] ?? "D",
      combo: COMBO[r.combo] ?? "",
      sync: SYNC[r.sync] ?? "",
      dxScore: r.dxScore,
      dxScoreMax: r.dxScoreMax,
      rating: r.rating,
    };
  };
  const best = records.best || {};
  return [...(best.new || []).map(conv("new")), ...(best.old || []).map(conv("old"))].filter(Boolean);
}

const levelText = (e) => (e.constant != null ? `${e.diff} ${e.constant.toFixed(1)}${e.estimated ? "?" : ""}` : `${e.diff} ${e.level}`);
const scoreText = (e) => [`${e.achievement.toFixed(4)}%`, e.grade, e.combo, e.sync].filter(Boolean).join(" ");
const frameOrder = (session, frame) => session.entries.map((e, i) => (e.frame === frame ? i : -1)).filter((i) => i >= 0);
const FRAME_NAME = { new: "신곡 15", old: "구곡 35" };
const FRAME_BUTTON = { new: "📋 신곡 15 (최신 버전)", old: "📋 구곡 35 (이전 버전)" };

// ---- 카드에 넣을 값(arcadeCard.js가 그린다). 레이팅 틀은 구간마다 다른 치유미 자체 디자인.
const MAIMAI_PLATES = [
  { min: 15000, name: "무지개", kind: "rainbow" },
  { min: 14500, name: "백금", kind: "metal", colors: ["#f4fbff", "#b9dcf2", "#eef8ff", "#8fb8d6"], edge: "#e6f6ff", text: "#123047" },
  { min: 14000, name: "금", kind: "metal", colors: ["#fff3b0", "#e6b422", "#fff0a0", "#b8860b"], edge: "#fff6c8", text: "#3d2a00" },
  { min: 13000, name: "은", kind: "metal", colors: ["#f7f9fc", "#b8c0cc", "#eef1f6", "#8e97a6"], edge: "#ffffff", text: "#1f2733" },
  { min: 12000, name: "동", kind: "metal", colors: ["#f3c49a", "#b46a3c", "#e8b183", "#7d4320"], edge: "#ffd8b5", text: "#2e1406" },
  { min: 10000, name: "보라", kind: "flat", colors: ["#c48bff", "#7b3fe0"], text: "#ffffff" },
  { min: 7000, name: "빨강", kind: "flat", colors: ["#ff8a8a", "#e0303f"], text: "#ffffff" },
  { min: 4000, name: "노랑", kind: "flat", colors: ["#ffe680", "#f0b400"], text: "#3a2a00" },
  { min: 2000, name: "초록", kind: "flat", colors: ["#8cf0a8", "#22a64a"], text: "#ffffff" },
  { min: 1000, name: "파랑", kind: "flat", colors: ["#8cc6ff", "#2f7be8"], text: "#ffffff" },
  { min: 0, name: "흰색", kind: "flat", colors: ["#ffffff", "#d6dbe6"], text: "#2a2f3c" },
];
const DIFF_COLOR = { BASIC: "#45c124", ADVANCED: "#f5b50a", EXPERT: "#ff5a66", MASTER: "#a05cdf", RE_MASTER: "#d8b8ff" };
const COMBO_COLOR = { "AP+": "#ffb300", AP: "#ffb300", "FC+": "#3ccf6e", FC: "#3ccf6e" };
const SYNC_COLOR = { "FDX+": "#3ab8ff", FDX: "#3ab8ff", "FS+": "#7ad0ff", FS: "#7ad0ff", SYNC: "#6b7389" };
const DAN_NAME = {
  ...Object.fromEntries(["初", "二", "三", "四", "五", "六", "七", "八", "九", "十"].flatMap((n, i) => [[`DAN_${i + 1}`, `${n}段`], [`SHIN_DAN_${i + 1}`, `真${n}段`]])),
  SHIN_KAIDEN: "真皆伝",
  URA_KAIDEN: "裏皆伝",
};
const SOURCE = "maishift(maimai.shiftpsh.com)";
const num = (v) => v.toLocaleString("ko-KR");
const sumOf = (list) => list.reduce((a, e) => a + (e.rating || 0), 0);

function summaryCard(session) {
  const p = session.player.profile.profile || {};
  const rating = p.rating ?? 0;
  const fresh = session.entries.filter((e) => e.frame === "new");
  const old = session.entries.filter((e) => e.frame === "old");
  const all = [...fresh, ...old];
  const minOf = (list) => (list.length ? Math.min(...list.map((e) => e.rating || 0)) : 0);
  const count = (fn) => all.filter(fn).length;
  return renderSummary({
    gameLabel: "maimai DX",
    accent: "#3cc8e6",
    name: String(p.name || session.handle).normalize("NFKC"),
    title: p.title?.text ? { text: p.title.text, tier: p.title.tier } : null,
    chips: [DAN_NAME[p.courseRank], p.classRank].filter(Boolean),
    meta: [p.playCount?.total != null ? `플레이 ${num(p.playCount.total)}회` : "", p.syncedAt ? `${relativeTime(p.syncedAt)} 갱신` : ""].filter(Boolean).join("  ·  "),
    plate: plateOf(MAIMAI_PLATES, rating),
    ratingText: num(rating),
    nextText: nextStepText(MAIMAI_PLATES, rating, num),
    tiles: [
      { label: `신곡 ${fresh.length}곡 (최신 버전) 합`, value: num(sumOf(fresh)), sub: `대상곡 최저 레이트 ${minOf(fresh)}` },
      { label: `구곡 ${old.length}곡 (이전 버전) 합`, value: num(sumOf(old)), sub: `대상곡 최저 레이트 ${minOf(old)}` },
      { label: "대상곡 SSS+", value: `${count((e) => e.grade === "SSS+")} / ${all.length}`, sub: `SSS 이상 ${count((e) => e.grade.startsWith("SSS"))}곡` },
      {
        label: "대상곡 AP · FC",
        value: `${count((e) => e.combo.startsWith("AP"))} · ${count((e) => e.combo.startsWith("FC") || e.combo.startsWith("AP"))}`,
        sub: "AP 곡 · FC 이상 곡",
      },
    ],
    source: SOURCE,
    footerRight: `Chiyumi · maishift @${session.handle}`,
  });
}

function frameCard(session, frame) {
  const p = session.player.profile.profile || {};
  const rating = p.rating ?? 0;
  const list = session.entries.filter((e) => e.frame === frame);
  return renderFrame({
    heading: frame === "new" ? `신곡 ${list.length} · 최신 버전 레이팅 대상곡` : `구곡 ${list.length} · 이전 버전 레이팅 대상곡`,
    subtitle: `${String(p.name || session.handle).normalize("NFKC")} · 레이트 합 ${num(sumOf(list))} · ? = 상수 추정`,
    cells: list.map((e) => ({
      color: DIFF_COLOR[e.diffKey],
      rank: e.rank,
      ratingText: String(e.rating),
      title: e.title,
      diffLabel: levelText(e),
      scoreText: `${e.achievement.toFixed(4)}%`,
      grade: e.grade,
      badges: [
        e.combo ? { text: e.combo, color: COMBO_COLOR[e.combo] ?? "#888" } : null,
        e.sync ? { text: e.sync, color: SYNC_COLOR[e.sync] ?? "#888", fg: e.sync === "SYNC" ? "#f2f3f7" : "#0b1a2a" } : null,
      ].filter(Boolean),
    })),
    plate: plateOf(MAIMAI_PLATES, rating),
    ratingText: num(rating),
    source: SOURCE,
    footerRight: `Chiyumi · maishift @${session.handle}`,
  });
}

const cardName = (kind) => `maimai-${kind}.png`;
function cardFile(session, kind) {
  if (!session.cards[kind]) session.cards[kind] = kind === "summary" ? summaryCard(session) : frameCard(session, kind);
  return new AttachmentBuilder(session.cards[kind], { name: cardName(kind) });
}

// 치유미 말투(냥체): 문장 한 줄마다 nya()를 붙인다. 빈 줄·주소가 든 줄·오류 코드 줄은 그대로 둔다(주소 뒤에 붙으면 링크가 깨짐).
const nyaLines = (text) =>
  text
    .split("\n")
    .map((line) => (!line.trim() || /https?:\/\//.test(line) || line.startsWith("(오류") ? line : nya(line)))
    .join("\n");

// 신곡·구곡이 무슨 뜻인지 화면마다 짧게 적어 둔다.
const CARD_HELP = {
  summary: [
    "레이팅은 **신곡 15곡**과 **구곡 35곡**의 레이트를 더한 값이에요.",
    "📋 **신곡 15**는 지금 버전(최신)에 나온 곡 중 레이트가 높은 15곡이에요.",
    "📋 **구곡 35**는 그 이전 버전 곡 중 레이트가 높은 35곡이에요.",
    "아래 버튼을 누르면 곡 목록을 볼 수 있어요.",
  ].join("\n"),
  new: [
    "지금 버전(최신)에 나온 곡 중 레이트가 높은 **15곡**이에요.",
    "이 15곡의 레이트 합이 레이팅에 들어가요.",
    "곡을 고르면 자세히 볼 수 있어요.",
  ].join("\n"),
  old: [
    "그 이전 버전 곡 중 레이트가 높은 **35곡**이에요.",
    "이 35곡의 레이트 합이 레이팅에 들어가요.",
    "곡을 고르면 자세히 볼 수 있어요.",
  ].join("\n"),
};

function cardEmbed(session, kind, { help = true } = {}) {
  const embed = new EmbedBuilder()
    .setAuthor({ name: `마이마이 DX · ${session.ownerName}`, url: profileUrl(session.handle) })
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

// 내 기록이면 갱신 방법·연결 해제, 남의 기록이면 maishift 프로필 링크
function manageRow(session) {
  return new ActionRowBuilder().addComponents(
    session.isOwn
      ? [
          new ButtonBuilder().setLabel("maishift 갱신 방법").setStyle(ButtonStyle.Link).setURL(GUIDE_URL),
          new ButtonBuilder().setCustomId(UNLINK_ID).setLabel("🔌 연결 해제").setStyle(ButtonStyle.Danger),
        ]
      : [new ButtonBuilder().setLabel("maishift 프로필").setStyle(ButtonStyle.Link).setURL(profileUrl(session.handle))],
  );
}

// ---- 처음 화면: 요약 카드 + 버튼 한 줄(신곡·구곡 목록, 공유, 새로고침)
function buildSummaryView(sessionId, session) {
  session.view = "summary";
  const main = [viewButton(sessionId, "new", FRAME_BUTTON.new, ButtonStyle.Primary), viewButton(sessionId, "old", FRAME_BUTTON.old, ButtonStyle.Primary), shareButton(sessionId, "summary")];
  if (session.isOwn) main.push(new ButtonBuilder().setCustomId(REFRESH_ID).setLabel("🔄 새로고침").setStyle(ButtonStyle.Secondary));
  return {
    content: null, // 연결 안내 같은 이전 글을 지운다(수정할 때 content를 빼면 디스코드가 그대로 둠)
    embeds: [cardEmbed(session, "summary")],
    files: [cardFile(session, "summary")],
    attachments: [], // 다른 화면에서 돌아올 때 이전 이미지를 지우고 새로 붙인다
    components: [new ActionRowBuilder().addComponents(main), memberRow(), manageRow(session)],
  };
}

// ---- 신곡 15 / 구곡 35 목록 카드 + 곡 고르기
function buildFrameView(sessionId, session, frame) {
  session.view = frame;
  const order = frameOrder(session, frame);
  const items = (indices) =>
    indices.map((i) => {
      const e = session.entries[i];
      return { index: i, label: `${e.rank}. ${e.title}`, description: `${levelText(e)} · ${scoreText(e)} · 레이트 ${e.rating}` };
    });
  // 드롭다운 하나에 25곡까지라 구곡은 1~25 / 26~35로 나눈다.
  const pickers = [
    buildMatchPicker(`${PICK_PREFIX}${sessionId}:${frame}1`, items(order.slice(0, 25)), `🔎 ${FRAME_NAME[frame]} 중 자세히 볼 곡${order.length > 25 ? " (1~25위)" : ""}`),
    order.length > 25 ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:${frame}2`, items(order.slice(25)), `🔎 ${FRAME_NAME[frame]} 중 자세히 볼 곡 (26~${order.length}위)`) : null,
  ].filter(Boolean);
  const other = frame === "new" ? "old" : "new";
  return {
    content: null,
    embeds: [cardEmbed(session, frame)],
    files: [cardFile(session, frame)],
    attachments: [],
    components: [
      ...pickers,
      new ActionRowBuilder().addComponents(
        viewButton(sessionId, "summary", "◀ 요약으로"),
        viewButton(sessionId, other, FRAME_BUTTON[other]),
        shareButton(sessionId, frame, "📢 이 목록 공유"),
      ),
    ],
  };
}

// ---- 곡 상세
function buildDetailEmbed(session, e) {
  const stars = dxStars(e.dxScore, e.dxScoreMax);
  return new EmbedBuilder()
    .setAuthor({ name: `${String(session.player.profile.profile?.name || session.handle).normalize("NFKC")} · 마이마이 DX` })
    .setTitle(clip(e.title, 256))
    .setColor(COLOR)
    .setDescription(`${e.frame === "new" ? "신곡" : "구곡"} 레이팅 대상곡 ${e.rank}위`)
    .addFields(
      { name: "난이도", value: `${e.difficulty} ${e.level}${e.constant != null ? ` (상수 ${e.constant.toFixed(1)}${e.estimated ? ", 추정" : ""})` : ""}`, inline: true },
      { name: "기록", value: `**${scoreText(e)}**`, inline: true },
      { name: "레이트", value: `${e.rating}${e.estimated ? " (추정)" : ""}`, inline: true },
      {
        name: "DX 스코어",
        value: `${(e.dxScore ?? 0).toLocaleString("ko-KR")} / ${(e.dxScoreMax ?? 0).toLocaleString("ko-KR")}${stars ? ` ${stars}` : ""}`,
        inline: true,
      },
    )
    .setFooter({ text: "maishift 제공 · SEGA와 무관한 비공식 기능" });
}

function buildDetailView(sessionId, session, index) {
  return {
    content: null,
    embeds: [buildDetailEmbed(session, session.entries[index])],
    files: [],
    attachments: [], // 카드 이미지를 내린다
    components: [
      buildDetailNavRow({
        navPrefix: DETAIL_PREFIX,
        backId: `${BACK_PREFIX}${sessionId}`, // 보던 목록(신곡/구곡)으로 돌아간다
        sharePrefix: SHARE_PREFIX,
        sessionId,
        order: frameOrder(session, session.entries[index].frame),
        index,
        unit: "곡",
      }),
    ],
  };
}

// 오류로 기록을 못 보여 줄 때의 아래쪽 줄
const errorRows = (isOwn, handle) => [memberRow(), manageRow({ isOwn, handle })];

// ---- 세션·화면 만들기
async function buildPlayerView(handle, { ownerName, isOwn, force = false, notice = null }) {
  const player = await getPlayer(handle, { force });
  const session = { kind: "maimai", handle, ownerName, isOwn, player, entries: toEntries(player.records), cards: {}, view: "summary" };
  const sessionId = createSession(session);
  return { ...buildSummaryView(sessionId, session), content: notice };
}

const displayName = (interaction) => interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

// 아직 연결 안 했을 때: 「maishift로 연결」 링크(15분, 본인 확인) + 「연결했어요」 확인 버튼.
function buildLinkView(interaction, notice = null) {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle("maishift 계정을 연결해 주세요")
    .setDescription(
      nyaLines([
        "마이마이 DX 기록은 maishift에서 가져와요.",
        "1. 아래 「maishift로 연결」을 눌러 maishift에 로그인하고 「허용」을 눌러요.",
        "2. 「연결했어요」 화면이 뜨면 여기로 돌아와 「✅ 연결했어요」를 눌러요.",
        "",
        "• maishift 프로필이 공개여야 기록이 보여요.",
        "• 치유미는 본인 확인만 하고, maishift·SEGA 비밀번호나 로그인 정보는 받지 않아요.",
        "• 연결 링크는 15분 동안만 쓸 수 있어요.",
        `• maishift 기록 갱신 방법: ${GUIDE_URL}`,
      ].join("\n")),
    )
    .setFooter({ text: "maishift 제공 · SEGA와 무관한 비공식 기능" });
  return {
    content: notice,
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel("maishift로 연결")
          .setStyle(ButtonStyle.Link)
          .setURL(makeLinkUrl({ id: interaction.user.id, name: displayName(interaction) })),
        new ButtonBuilder().setCustomId(CHECK_ID).setLabel("✅ 연결했어요").setStyle(ButtonStyle.Success),
      ),
    ],
  };
}

// 게임 버튼(마이마이 DX): 연결 안 했으면 연결 안내, 했으면 내 기록.
async function handleMaimaiButton(interaction) {
  if (!isMaishiftConfigured()) {
    await interaction.reply({ content: nya("마이마이 DX 전적 검색은 아직 준비 중입니다.") + "\n(오류 코드: STATS-007)", ephemeral: true });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  const handle = getLinkedHandle(interaction.user.id);
  if (!handle) {
    await interaction.editReply(buildLinkView(interaction));
    rememberStatsMessage(interaction);
    return;
  }
  try {
    await interaction.editReply(await buildPlayerView(handle, { ownerName: displayName(interaction), isOwn: true }));
  } catch (error) {
    await interaction.editReply({ content: failMessage(error), embeds: [], components: errorRows(true, handle) });
  }
  rememberStatsMessage(interaction);
}

// ---- 버튼·드롭다운 (처리했으면 true)
const lastRefresh = new Map(); // userId → ms

async function handleMaimaiComponent(interaction) {
  const id = interaction.customId;
  if (!id.startsWith(MAI_PREFIX)) return false;

  if (id === CHECK_ID) {
    await interaction.deferUpdate();
    await loadLinks(true).catch((error) => console.error("[maishift] 연결 목록 읽기 실패:", error.message));
    const handle = getLinkedHandle(interaction.user.id);
    if (!handle) {
      await interaction.editReply(
        buildLinkView(interaction, nyaLines("⏳ 아직 연결이 확인되지 않았어요.\nmaishift에서 「허용」을 누른 뒤 「연결했어요」 화면이 떴는지 확인해 주세요.")),
      );
      return true;
    }
    try {
      await interaction.editReply(
        await buildPlayerView(handle, {
          ownerName: displayName(interaction),
          isOwn: true,
          force: true,
          notice: nyaLines(`✅ maishift 「${handle}」 계정을 연결했어요.\nmaishift에서 기록을 갱신하면 여기에도 반영돼요.`),
        }),
      );
    } catch (error) {
      await interaction.editReply({ content: failMessage(error), embeds: [], components: errorRows(true, handle) });
    }
    return true;
  }

  if (id === UNLINK_ID) {
    await interaction.deferUpdate();
    await removeLink(interaction.user.id);
    await interaction.editReply({
      content:
        nyaLines("maishift 연결을 끊고 저장된 연결 정보를 지웠습니다.\n다시 보려면 /전적검색 → 아케이드 게임 → 마이마이 DX에서 다시 연결해 주세요."),
      embeds: [],
      components: [],
    });
    return true;
  }

  if (id === REFRESH_ID) {
    const handle = getLinkedHandle(interaction.user.id);
    await interaction.deferUpdate();
    if (!handle) {
      await interaction.editReply({ content: nya("maishift가 연결되어 있지 않습니다."), embeds: [], components: [] });
      return true;
    }
    // maishift 이용 한도를 아끼려고 새로고침은 1분에 한 번만 받는다.
    const allowed = Date.now() - (lastRefresh.get(interaction.user.id) ?? 0) >= MANUAL_REFRESH_GAP_MS;
    if (allowed) lastRefresh.set(interaction.user.id, Date.now());
    try {
      await interaction.editReply(
        await buildPlayerView(handle, {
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
    const handle = targetId ? getLinkedHandle(targetId) : null;
    if (!handle) {
      await interaction.reply({
        content: nyaLines(`${name}님은 maishift를 연결하지 않았습니다.\n본인이 /전적검색 → 아케이드 게임 → 마이마이 DX에서 maishift를 연결하면 볼 수 있어요.\n(오류 코드: STATS-011)`),
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return true;
    }
    await interaction.deferUpdate();
    try {
      await interaction.editReply(await buildPlayerView(handle, { ownerName: name, isOwn: targetId === interaction.user.id }));
    } catch (error) {
      await interaction.followUp({ content: failMessage(error), ephemeral: true });
    }
    return true;
  }

  const prefix = [VIEW_PREFIX, PICK_PREFIX, DETAIL_PREFIX, BACK_PREFIX, SHARE_PREFIX].find((p) => id.startsWith(p));
  if (!prefix) return false;

  const [sessionId, arg] = id.slice(prefix.length).split(":");
  const session = getSession(sessionId);
  if (!session || session.kind !== "maimai") {
    await interaction.reply({ content: EXPIRED(), ephemeral: true });
    return true;
  }

  // 화면 바꾸기: 요약 ↔ 신곡 15 ↔ 구곡 35
  if (prefix === VIEW_PREFIX) {
    await interaction.update(arg === "new" || arg === "old" ? buildFrameView(sessionId, session, arg) : buildSummaryView(sessionId, session));
    return true;
  }
  // 카드 이미지(요약·신곡·구곡)를 채널에 공유
  if (prefix === SHARE_PREFIX && ["summary", "new", "old"].includes(arg)) {
    await interaction.reply({
      content: nya(`📢 <@${interaction.user.id}>님이 공유한 마이마이 DX ${arg === "summary" ? "기록" : `${FRAME_NAME[arg]} 레이팅 대상곡`}이에요!`),
      embeds: [cardEmbed(session, arg, { help: false })], // 공유 글에는 설명 없이 카드만
      files: [cardFile(session, arg)],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  // 곡 상세에서 「목록으로」: 보던 목록(신곡/구곡)으로
  if (prefix === BACK_PREFIX) {
    await interaction.update(session.view === "new" || session.view === "old" ? buildFrameView(sessionId, session, session.view) : buildSummaryView(sessionId, session));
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
      content: nya(`📢 <@${interaction.user.id}>님이 공유한 마이마이 DX 기록이에요!`),
      embeds: [buildDetailEmbed(session, entry)],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  await interaction.update(buildDetailView(sessionId, session, index));
  return true;
}

module.exports = {
  USER_ID: USER_ID,
  isMaishiftConfigured,
  handleMaimaiButton,
  handleMaimaiComponent,
  // 테스트용
  toEntries,
  buildSummaryView,
  buildFrameView,
  buildDetailView,
};
