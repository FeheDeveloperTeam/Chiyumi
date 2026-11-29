// /전적검색 → 아케이드 게임(SEGA) → 마이마이 DX: maishift(maimai.shiftpsh.com) 기록.
//   처음엔 maishift 핸들 입력 창 → 연결하면 레이팅 대상곡(신곡 15·구곡 35) 목록 → 곡 상세(같은 메시지 안에서 전환) → 채널에 공유.
//   아래에서 다른 멤버의 기록을 보거나, 새로고침·핸들 바꾸기·연결 해제를 할 수 있다.
// 화면 부품과 이전 메시지 정리는 statsUi.js를 롤·발로란트 전적검색과 함께 쓴다.
const {
  ActionRowBuilder,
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
const { MaishiftError, isMaishiftConfigured, getPlayer, checkHandle, parseHandle, profileUrl, GUIDE_URL } = require("./maishift");
const { getLinkedHandle, saveLink, removeLink } = require("./maishiftLinks");
const { relativeTime, buildFilterRow, buildMatchPicker, buildDetailNavRow, deleteGamePicker, rememberStatsMessage } = require("./statsUi");

const MAI_MODAL_ID = "stats-modal-mai";
const MAI_PREFIX = "stats-mai"; // 아래 버튼·드롭다운 ID는 모두 이걸로 시작한다
const FILTER_PREFIX = "stats-maifilter:";
const PICK_PREFIX = "stats-maipick:";
const DETAIL_PREFIX = "stats-maidetail:";
const BACK_PREFIX = "stats-maiback:";
const SHARE_PREFIX = "stats-maishare:";
const USER_ID = "stats-maiuser"; // 다른 멤버 고르기
const REFRESH_ID = "stats-mairefresh";
const RELINK_ID = "stats-mailink"; // 핸들 바꾸기(입력 창)
const UNLINK_ID = "stats-maiunlink";
const COLOR = 0x3cc8e6;
const MANUAL_REFRESH_GAP_MS = 60_000;

// 한 칸(1024자)에 12곡까지는 늘 들어가서 12곡씩 나눈다: 신곡 1~12·13~15, 구곡 1~12·13~24·25~35 (버튼 최대 5개)
const PAGE_SIZE = 12;
const FRAME_LABEL = { new: "신곡", old: "구곡" };

const DIFF_SHORT = { BASIC: "BAS", ADVANCED: "ADV", EXPERT: "EXP", MASTER: "MAS", RE_MASTER: "Re:MAS" };
const DIFF_LONG = { BASIC: "Basic", ADVANCED: "Advanced", EXPERT: "Expert", MASTER: "Master", RE_MASTER: "Re:Master" };
const COMBO = { PLAYED: "", FULL_COMBO: "FC", FULL_COMBO_PLUS: "FC+", ALL_PERFECT: "AP", ALL_PERFECT_PLUS: "AP+" };
const SYNC = { PLAYED: "", SYNC_PLAY: "SYNC", FULL_SYNC: "FS", FULL_SYNC_PLUS: "FS+", FULL_SYNC_DX: "FDX", FULL_SYNC_DX_PLUS: "FDX+" };
const GRADES = [[100.5, "SSS+"], [100, "SSS"], [99.5, "SS+"], [99, "SS"], [98, "S+"], [97, "S"], [94, "AAA"], [90, "AA"], [80, "A"], [75, "BBB"], [70, "BB"], [60, "B"], [50, "C"], [0, "D"]];
const DAN = {
  NONE: "없음",
  ...Object.fromEntries(["初", "二", "三", "四", "五", "六", "七", "八", "九", "十"].flatMap((n, i) => [[`DAN_${i + 1}`, `${n}段`], [`SHIN_DAN_${i + 1}`, `真${n}段`]])),
  SHIN_KAIDEN: "真皆伝",
  URA_KAIDEN: "裏皆伝",
};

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

// 목록 페이지: [{ id: "new-0", label: "신곡 1~12", frame, items: [entries 번호…] }]
function buildPages(entries) {
  const pages = [];
  for (const frame of ["new", "old"]) {
    const items = entries.map((e, i) => (e.frame === frame ? i : -1)).filter((i) => i >= 0);
    for (let start = 0; start < items.length; start += PAGE_SIZE) {
      const chunk = items.slice(start, start + PAGE_SIZE);
      pages.push({ id: `${frame}-${start / PAGE_SIZE}`, label: `${FRAME_LABEL[frame]} ${start + 1}~${start + chunk.length}`, frame, items: chunk });
    }
  }
  return pages;
}

const currentPage = (session) => session.pages.find((p) => p.id === session.filter) ?? session.pages[0];
const visibleOrder = (session) => currentPage(session)?.items ?? [];

const levelText = (e) => (e.constant != null ? `${e.diff} ${e.constant.toFixed(1)}${e.estimated ? "?" : ""}` : `${e.diff} ${e.level}`);
const scoreText = (e) => [`${e.achievement.toFixed(4)}%`, e.grade, e.combo, e.sync].filter(Boolean).join(" ");

// 12곡이 칸 한도(1024자)에 들어가도록 곡명은 24자에서 자른다. 혹시 넘으면 들어가는 곡까지만 보여 준다.
function listLines(session, order) {
  const lines = [];
  const shown = [];
  let length = 0;
  for (const index of order) {
    const e = session.entries[index];
    const line = `\`${e.rank}\` **${clip(e.title, 24)}** [${levelText(e)}] · ${scoreText(e)} · ${e.rating}`;
    if (length + line.length + 1 > 1020) break;
    lines.push(line);
    shown.push(index);
    length += line.length + 1;
  }
  return { lines, shown };
}

// ---- 아래쪽 줄: 다른 멤버 보기 + (내 기록이면) 새로고침·갱신 방법·핸들 바꾸기·연결 해제
function buildExtraRows(session) {
  const buttons = session?.isOwn
    ? [
        new ButtonBuilder().setCustomId(REFRESH_ID).setLabel("🔄 새로고침").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setLabel("maishift 갱신 방법").setStyle(ButtonStyle.Link).setURL(GUIDE_URL),
        new ButtonBuilder().setCustomId(RELINK_ID).setLabel("✏️ 핸들 바꾸기").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(UNLINK_ID).setLabel("🔌 연결 해제").setStyle(ButtonStyle.Danger),
      ]
    : session
      ? [new ButtonBuilder().setLabel("maishift 프로필").setStyle(ButtonStyle.Link).setURL(profileUrl(session.handle))]
      : [];
  return [
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder().setCustomId(USER_ID).setPlaceholder("👥 다른 멤버의 기록 보기").setMinValues(1).setMaxValues(1),
    ),
    buttons.length > 0 ? new ActionRowBuilder().addComponents(buttons) : null,
  ].filter(Boolean);
}

// ---- 목록 화면
function buildListView(sessionId, session) {
  const { profile, records } = session.player;
  const p = profile.profile || {};
  const page = currentPage(session);
  const { lines, shown } = listLines(session, visibleOrder(session));
  const frameName = FRAME_LABEL[page?.frame] ?? "";
  const sum = session.entries.filter((e) => e.frame === page?.frame).reduce((a, e) => a + (e.rating || 0), 0);

  const embed = new EmbedBuilder()
    .setAuthor({ name: `마이마이 DX · ${session.ownerName}` })
    .setTitle(p.name || session.handle)
    .setURL(profileUrl(session.handle))
    .setColor(COLOR)
    .addFields(
      { name: "레이팅", value: `**${(p.rating ?? 0).toLocaleString("ko-KR")}**`, inline: true },
      { name: "단 · 클래스", value: `${DAN[p.courseRank] ?? "-"} · ${p.classRank ?? "-"}`, inline: true },
      {
        name: "플레이",
        value: `${p.playCount?.total != null ? `${p.playCount.total.toLocaleString("ko-KR")}회` : "-"}${p.syncedAt ? `\n갱신: ${relativeTime(p.syncedAt)}` : ""}`,
        inline: true,
      },
      {
        name: page ? `${page.label} · ${frameName} 레이트 합 ${sum.toLocaleString("ko-KR")}` : "레이팅 대상곡",
        value: lines.join("\n") || "기록이 없습니다",
      },
    )
    .setFooter({
      text:
        `${shown.length > 0 ? "아래 목록에서 곡을 고르면 자세히 볼 수 있어요 · " : ""}` +
        "maishift 제공 · maishift에 마지막으로 갱신한 기록 기준 · ? = 상수 추정 · SEGA와 무관한 비공식 기능",
    });
  if (p.title?.text) embed.setDescription(`「${clip(p.title.text, 80)}」`);
  if (p.iconUrl) embed.setThumbnail(p.iconUrl); // maishift가 준 주소 그대로(약관)

  const filterRow = buildFilterRow(
    FILTER_PREFIX,
    sessionId,
    session.pages.map((p) => ({ id: p.id, label: p.label })),
    page?.id,
  );
  const picker = buildMatchPicker(
    `${PICK_PREFIX}${sessionId}`,
    shown.map((index) => {
      const e = session.entries[index];
      return { index, label: `${FRAME_LABEL[e.frame]} ${e.rank}. ${e.title}`, description: `${levelText(e)} · ${scoreText(e)} · 레이트 ${e.rating}` };
    }),
    "🔎 자세히 볼 곡을 고르세요",
  );
  return { embeds: [embed], components: [filterRow, picker, ...buildExtraRows(session)].filter(Boolean) };
}

// ---- 상세 화면
function buildDetailEmbed(session, e) {
  const stars = dxStars(e.dxScore, e.dxScoreMax);
  return new EmbedBuilder()
    .setAuthor({ name: `${session.player.profile.profile?.name || session.handle} · 마이마이 DX` })
    .setTitle(clip(e.title, 256))
    .setColor(COLOR)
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
  const { shown } = listLines(session, visibleOrder(session));
  return {
    embeds: [buildDetailEmbed(session, session.entries[index])],
    components: [
      buildDetailNavRow({ navPrefix: DETAIL_PREFIX, backId: `${BACK_PREFIX}${sessionId}`, sharePrefix: SHARE_PREFIX, sessionId, order: shown, index, unit: "곡" }),
    ],
  };
}

// ---- 세션·화면 만들기
async function buildPlayerView(handle, { ownerName, isOwn, force = false, notice = null }) {
  const player = await getPlayer(handle, { force });
  const entries = toEntries(player.records);
  const pages = buildPages(entries);
  const session = { kind: "maimai", handle, ownerName, isOwn, player, entries, pages, filter: pages[0]?.id ?? null };
  const sessionId = createSession(session);
  return { content: notice, ...buildListView(sessionId, session) };
}

function showLinkModal(interaction) {
  const modal = new ModalBuilder().setCustomId(MAI_MODAL_ID).setTitle("마이마이 DX · maishift 연결");
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("handle")
        .setLabel("maishift 핸들 또는 프로필 주소")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("예: maimai.shiftpsh.com/profile/핸들 (maishift 프로필이 공개여야 해요)")
        .setMaxLength(120)
        .setRequired(true),
    ),
  );
  return interaction.showModal(modal);
}

const displayName = (interaction) => interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

// 게임 버튼(마이마이 DX): 연결 안 했으면 핸들 입력 창, 했으면 내 기록.
async function handleMaimaiButton(interaction) {
  if (!isMaishiftConfigured()) {
    await interaction.reply({ content: nya("마이마이 DX 전적 검색은 아직 준비 중입니다.") + "\n(오류 코드: STATS-007)", ephemeral: true });
    return;
  }
  const handle = getLinkedHandle(interaction.user.id);
  if (!handle) {
    await showLinkModal(interaction);
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  try {
    await interaction.editReply(await buildPlayerView(handle, { ownerName: displayName(interaction), isOwn: true }));
  } catch (error) {
    await interaction.editReply({ content: failMessage(error), embeds: [], components: buildExtraRows({ isOwn: true, handle }) });
  }
  rememberStatsMessage(interaction);
}

// 핸들 입력 창 제출: 핸들이 있고 공개인지 확인 → 저장 → 바로 기록을 보여 준다.
async function handleMaimaiModal(interaction) {
  const handle = parseHandle(interaction.fields.getTextInputValue("handle"));
  const guide = `\nmaishift에 가입하고 기록을 한 번 갱신한 뒤, 프로필 주소의 핸들을 넣어 주세요: <${GUIDE_URL}>`;
  if (!handle) {
    await interaction.reply({ content: nya("maishift 핸들 형식이 올바르지 않습니다.") + guide + "\n(오류 코드: STATS-009)", ephemeral: true });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  try {
    await checkHandle(handle);
  } catch (error) {
    await interaction.editReply(`${nya(errorText(error))}${errorCode(error) === "STATS-009" ? guide : ""}\n(오류 코드: ${errorCode(error)})`);
    return;
  }
  try {
    await saveLink({ id: interaction.user.id, name: displayName(interaction) }, handle);
  } catch (error) {
    console.error("[maishift 연결 저장]", error.message);
    await interaction.editReply(nya("연결 정보를 저장하지 못했습니다. 잠시 후 다시 시도해주세요.") + "\n(오류 코드: STATS-003)");
    return;
  }
  try {
    await interaction.editReply(
      await buildPlayerView(handle, {
        ownerName: displayName(interaction),
        isOwn: true,
        force: true,
        notice: `✅ maishift 핸들 **${handle}**을(를) 연결했어요. maishift에서 기록을 갱신하면 여기에도 반영돼요.`,
      }),
    );
  } catch (error) {
    await interaction.editReply(failMessage(error));
  }
  rememberStatsMessage(interaction);
}

// ---- 버튼·드롭다운 (처리했으면 true)
const lastRefresh = new Map(); // userId → ms

async function handleMaimaiComponent(interaction) {
  const id = interaction.customId;
  if (!id.startsWith(MAI_PREFIX)) return false;

  if (id === RELINK_ID) {
    await showLinkModal(interaction);
    return true;
  }

  if (id === UNLINK_ID) {
    await interaction.deferUpdate();
    await removeLink(interaction.user.id);
    await interaction.editReply({
      content: nya("maishift 연결을 끊었습니다.") + "\n다시 보려면 /전적검색 → 아케이드 게임 → 마이마이 DX에서 핸들을 넣어 주세요.",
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
        content: nya(`${name}님은 maishift를 연결하지 않았습니다.`) + "\n본인이 /전적검색 → 아케이드 게임 → 마이마이 DX에서 핸들을 넣으면 볼 수 있어요.\n(오류 코드: STATS-011)",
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

  const prefix = [FILTER_PREFIX, PICK_PREFIX, DETAIL_PREFIX, BACK_PREFIX, SHARE_PREFIX].find((p) => id.startsWith(p));
  if (!prefix) return false;

  const [sessionId, arg] = id.slice(prefix.length).split(":");
  const session = getSession(sessionId);
  if (!session || session.kind !== "maimai") {
    await interaction.reply({ content: EXPIRED(), ephemeral: true });
    return true;
  }

  if (prefix === FILTER_PREFIX) {
    session.filter = session.pages.some((p) => p.id === arg) ? arg : session.pages[0]?.id ?? null;
    await interaction.update(buildListView(sessionId, session));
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
  MAI_MODAL_ID,
  USER_ID: USER_ID,
  isMaishiftConfigured,
  handleMaimaiButton,
  handleMaimaiModal,
  handleMaimaiComponent,
  // 테스트용
  toEntries,
  buildPages,
  buildListView,
  buildDetailView,
};
