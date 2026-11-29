// /전적검색 → 아케이드 게임(SEGA) → 마이마이 DX: maishift(maimai.shiftpsh.com) 기록.
//   처음엔 「maishift로 연결」(fehe.dev가 maishift 로그인으로 본인 확인) → 연결하면 레이팅 대상곡(신곡 15·구곡 35) 카드 이미지(maimaiCard.js) → 드롭다운으로 곡 상세(같은 메시지 안에서 전환) → 채널에 공유.
//   아래에서 다른 멤버의 기록을 보거나, 새로고침·연결 해제를 할 수 있다.
// 화면 부품과 이전 메시지 정리는 statsUi.js를 롤·발로란트 전적검색과 함께 쓴다.
const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, UserSelectMenuBuilder } = require("discord.js");
const { renderB50 } = require("./maimaiCard");
const { nya } = require("./nya");
const { createSession, getSession } = require("./statsSession");
const { MaishiftError, isMaishiftConfigured, getPlayer, makeLinkUrl, profileUrl, GUIDE_URL } = require("./maishift");
const { loadLinks, getLinkedHandle, removeLink } = require("./maishiftLinks");
const { relativeTime, buildMatchPicker, buildDetailNavRow, deleteGamePicker, rememberStatsMessage } = require("./statsUi");

const MAI_PREFIX = "stats-mai"; // 아래 버튼·드롭다운 ID는 모두 이걸로 시작한다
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

// 레이팅 대상곡 카드(maimaiCard.js). 같은 화면에서 상세↔목록을 오갈 때 다시 그리지 않게 세션에 둔다.
const CARD_NAME = "maimai-b50.png";
function cardFiles(session) {
  if (!session.card) {
    const p = session.player.profile.profile || {};
    session.card = renderB50({ profile: p, handle: session.handle, entries: session.entries, updatedText: relativeTime(p.syncedAt) });
  }
  return [new AttachmentBuilder(session.card, { name: CARD_NAME })];
}

// 곡 고르기: 드롭다운 하나에 25곡까지라 신곡 15 / 구곡 1~25 / 구곡 26~35로 나눈다.
function buildPickers(sessionId, session) {
  const items = (indices) =>
    indices.map((i) => {
      const e = session.entries[i];
      return { index: i, label: `${e.rank}. ${e.title}`, description: `${levelText(e)} · ${scoreText(e)} · 레이트 ${e.rating}` };
    });
  const fresh = frameOrder(session, "new");
  const old = frameOrder(session, "old");
  return [
    fresh.length ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:new`, items(fresh), `🔎 신곡 ${fresh.length}곡 중 자세히 볼 곡`) : null,
    old.length ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:old1`, items(old.slice(0, 25)), `🔎 구곡 1~${Math.min(25, old.length)}위 중 자세히 볼 곡`) : null,
    old.length > 25 ? buildMatchPicker(`${PICK_PREFIX}${sessionId}:old2`, items(old.slice(25)), `🔎 구곡 26~${old.length}위 중 자세히 볼 곡`) : null,
  ].filter(Boolean);
}

// ---- 아래쪽 줄: 다른 멤버 보기 + 버튼(내 기록이면 새로고침·채널에 공유·갱신 방법·연결 해제, 남의 기록이면 공유·프로필)
function buildExtraRows(session, sessionId) {
  const share = sessionId
    ? [new ButtonBuilder().setCustomId(`${SHARE_PREFIX}${sessionId}:card`).setLabel("📢 채널에 공유").setStyle(ButtonStyle.Success)]
    : [];
  const buttons = session?.isOwn
    ? [
        new ButtonBuilder().setCustomId(REFRESH_ID).setLabel("🔄 새로고침").setStyle(ButtonStyle.Primary),
        ...share,
        new ButtonBuilder().setLabel("maishift 갱신 방법").setStyle(ButtonStyle.Link).setURL(GUIDE_URL),
        new ButtonBuilder().setCustomId(UNLINK_ID).setLabel("🔌 연결 해제").setStyle(ButtonStyle.Danger),
      ]
    : session
      ? [...share, new ButtonBuilder().setLabel("maishift 프로필").setStyle(ButtonStyle.Link).setURL(profileUrl(session.handle))]
      : [];
  return [
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder().setCustomId(USER_ID).setPlaceholder("👥 다른 멤버의 기록 보기").setMinValues(1).setMaxValues(1),
    ),
    buttons.length > 0 ? new ActionRowBuilder().addComponents(buttons) : null,
  ].filter(Boolean);
}

// ---- 목록 화면: 레이팅 대상곡 카드 이미지 한 장
function buildCardEmbed(session) {
  const p = session.player.profile.profile || {};
  return new EmbedBuilder()
    .setAuthor({ name: `마이마이 DX · ${session.ownerName}` })
    .setTitle(`${String(p.name || session.handle).normalize("NFKC")} · 레이팅 ${(p.rating ?? 0).toLocaleString("ko-KR")}`)
    .setURL(profileUrl(session.handle))
    .setColor(COLOR)
    .setImage(`attachment://${CARD_NAME}`)
    .setFooter({ text: "maishift 제공 · maishift에 마지막으로 갱신한 기록 기준 · SEGA와 무관한 비공식 기능" });
}

function buildListView(sessionId, session) {
  return {
    embeds: [buildCardEmbed(session)],
    files: cardFiles(session),
    attachments: [], // 상세 화면에서 돌아올 때 이전 첨부를 지우고 새 카드만 붙인다
    components: [...buildPickers(sessionId, session), ...buildExtraRows(session, sessionId)],
  };
}

// ---- 상세 화면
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
    embeds: [buildDetailEmbed(session, session.entries[index])],
    files: [],
    attachments: [], // 카드 이미지를 내린다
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

// ---- 세션·화면 만들기
async function buildPlayerView(handle, { ownerName, isOwn, force = false, notice = null }) {
  const player = await getPlayer(handle, { force });
  const session = { kind: "maimai", handle, ownerName, isOwn, player, entries: toEntries(player.records), card: null };
  const sessionId = createSession(session);
  return { content: notice, ...buildListView(sessionId, session) };
}

const displayName = (interaction) => interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

// 아직 연결 안 했을 때: 「maishift로 연결」 링크(15분, 본인 확인) + 「연결했어요」 확인 버튼.
function buildLinkView(interaction, notice = null) {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle("maishift 계정을 연결해 주세요")
    .setDescription(
      [
        "마이마이 DX 기록은 maishift(maimai.shiftpsh.com)에서 가져와요.",
        "1. 아래 「maishift로 연결」을 눌러 maishift에 로그인하고 「허용」을 눌러요.",
        "2. 「연결했어요」 화면이 뜨면 여기로 돌아와 「✅ 연결했어요」를 눌러요.",
        "",
        "• maishift 프로필이 공개여야 기록이 보여요.",
        "• 치유미는 본인 확인만 하고, maishift·SEGA 비밀번호나 로그인 정보는 받지 않아요.",
        "• 연결 링크는 15분 동안만 쓸 수 있어요.",
        `• maishift 기록 갱신 방법: ${GUIDE_URL}`,
      ].join("\n"),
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
    await interaction.editReply({ content: failMessage(error), embeds: [], components: buildExtraRows({ isOwn: true, handle }) });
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
        buildLinkView(interaction, "⏳ 아직 연결이 확인되지 않았어요. maishift에서 「허용」을 누른 뒤 「연결했어요」 화면이 떴는지 확인해 주세요."),
      );
      return true;
    }
    try {
      await interaction.editReply(
        await buildPlayerView(handle, {
          ownerName: displayName(interaction),
          isOwn: true,
          force: true,
          notice: `✅ maishift 「${handle}」 계정을 연결했어요. maishift에서 기록을 갱신하면 여기에도 반영돼요.`,
        }),
      );
    } catch (error) {
      await interaction.editReply({ content: failMessage(error), embeds: [], components: buildExtraRows({ isOwn: true, handle }) });
    }
    return true;
  }

  if (id === UNLINK_ID) {
    await interaction.deferUpdate();
    await removeLink(interaction.user.id);
    await interaction.editReply({
      content:
        nya("maishift 연결을 끊고 저장된 연결 정보를 지웠습니다.") + "\n다시 보려면 /전적검색 → 아케이드 게임 → 마이마이 DX에서 다시 연결해 주세요.",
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
          notice: allowed ? null : "⏳ 새로고침은 1분에 한 번만 할 수 있어요.",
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
        content: nya(`${name}님은 maishift를 연결하지 않았습니다.`) + "\n본인이 /전적검색 → 아케이드 게임 → 마이마이 DX에서 maishift를 연결하면 볼 수 있어요.\n(오류 코드: STATS-011)",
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

  const prefix = [PICK_PREFIX, DETAIL_PREFIX, BACK_PREFIX, SHARE_PREFIX].find((p) => id.startsWith(p));
  if (!prefix) return false;

  const [sessionId, arg] = id.slice(prefix.length).split(":");
  const session = getSession(sessionId);
  if (!session || session.kind !== "maimai") {
    await interaction.reply({ content: EXPIRED(), ephemeral: true });
    return true;
  }

  // 카드 이미지 전체를 채널에 공유
  if (prefix === SHARE_PREFIX && arg === "card") {
    await interaction.reply({
      content: `📢 <@${interaction.user.id}>님이 공유한 마이마이 DX 레이팅 대상곡`,
      embeds: [buildCardEmbed(session)],
      files: cardFiles(session),
      allowedMentions: { parse: [] },
    });
    return true;
  }
  if (prefix === BACK_PREFIX) {
    await interaction.update(buildListView(sessionId, session));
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
      content: `📢 <@${interaction.user.id}>님이 공유한 마이마이 DX 기록`,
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
  buildListView,
  buildDetailView,
};
