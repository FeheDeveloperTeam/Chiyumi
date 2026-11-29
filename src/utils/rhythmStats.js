// /전적검색 → 마이마이 DX·츄니즘: Kamaitachi 닉네임 입력 창, 프로필 + 베스트/최근 기록 목록, 곡 상세(같은 메시지 안에서 전환).
// 화면 부품과 이전 메시지 정리는 statsUi.js를 롤·발로란트 전적검색과 함께 쓴다.
const { EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require("discord.js");
const { nya } = require("./nya");
const { createSession, getSession } = require("./statsSession");
const {
  getKtUser,
  getKtGameProfile,
  getKtBestPbs,
  getKtRecentScores,
  getKtGameConfig,
  ktProfileUrl,
  getKtPfpUrl,
} = require("./kamaitachi");
const {
  relativeTime,
  buildFilterRow,
  buildMatchPicker,
  buildDetailNavRow,
  deleteGamePicker,
  rememberStatsMessage,
} = require("./statsUi");

const RG_MODAL_PREFIX = "stats-modal-rg:"; // 뒤에 게임 ID
const RG_PREFIX = "stats-r"; // 아래 버튼·드롭다운 ID는 모두 이걸로 시작한다
const RG_FILTER_PREFIX = "stats-rfilter:";
const RG_PICK_PREFIX = "stats-rpick:";
const RG_DETAIL_PREFIX = "stats-rdetail:";
const RG_BACK_PREFIX = "stats-rback:";
const RG_SHARE_PREFIX = "stats-rshare:";
const LIST_SIZE = 10;

const FILTERS = [
  { id: "best", label: "베스트 (레이팅 순)" },
  { id: "recent", label: "최근 기록" },
];

// 게임별 차이: 레이팅 이름, 곡 레이트 이름, 단·컬러 표시 순서, 점수 표기
const MAIMAI_LAMP = { FAILED: "실패", CLEAR: "", "FULL COMBO": "FC", "FULL COMBO+": "FC+", "ALL PERFECT": "AP", "ALL PERFECT+": "AP+" };
const CHUNI_NOTE_LAMP = { NONE: "", "FULL COMBO": "FC", "ALL JUSTICE": "AJ", "ALL JUSTICE CRITICAL": "AJC" };
const JUDGEMENT_NAMES = {
  pcrit: "CRITICAL PERFECT",
  perfect: "PERFECT",
  great: "GREAT",
  good: "GOOD",
  miss: "MISS",
  jcrit: "JUSTICE CRITICAL",
  justice: "JUSTICE",
  attack: "ATTACK",
};

const GAMES = {
  maimaidx: {
    label: "마이마이 DX",
    color: 0x3cc8e6,
    profileAlg: "naiveRate",
    scoreAlg: "rate",
    formatRating: (v) => Math.round(v).toLocaleString("ko-KR"),
    formatScoreRating: (v) => String(Math.round(v)),
    classes: [
      ["dan", "단"],
      ["colour", "레이팅 색"],
      ["matchingClass", "매칭 클래스"],
    ],
    scoreText(sd) {
      const lamp = MAIMAI_LAMP[sd.lamp] ?? sd.lamp;
      return [`${Number(sd.percent).toFixed(4)}%`, sd.grade, lamp].filter(Boolean).join(" ");
    },
  },
  chunithm: {
    label: "츄니즘",
    color: 0xf2b632,
    profileAlg: "naiveRating",
    scoreAlg: "rating",
    formatRating: (v) => Number(v).toFixed(2),
    formatScoreRating: (v) => Number(v).toFixed(2),
    classes: [
      ["colour", "레이팅 색"],
      ["dan", "단"],
      ["emblem", "엠블럼"],
    ],
    scoreText(sd) {
      const note = CHUNI_NOTE_LAMP[sd.noteLamp] ?? sd.noteLamp;
      // CLEAR는 기본이라 생략하고, HARD 이상 게이지나 실패만 적는다.
      const clear = sd.clearLamp === "CLEAR" ? "" : sd.clearLamp === "FAILED" ? "실패" : sd.clearLamp;
      return [Number(sd.score).toLocaleString("ko-KR"), sd.grade, note, clear].filter(Boolean).join(" ");
    },
  },
};

const isRhythmGame = (game) => Object.hasOwn(GAMES, game);

const EXPIRED = () => nya("전적 정보가 만료되었습니다. 다시 검색해주세요.") + "\n(오류 코드: STATS-004)";
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

async function showRhythmStatsModal(interaction, game) {
  const def = GAMES[game];
  const modal = new ModalBuilder().setCustomId(`${RG_MODAL_PREFIX}${game}`).setTitle(`${def.label} 전적 검색`);
  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("kt_name")
        .setLabel("Kamaitachi 닉네임 (kamai.tachi.ac)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("Kamaitachi에 기록을 올린 닉네임 또는 프로필 주소")
        .setMaxLength(120)
        .setRequired(true),
    ),
  );
  await interaction.showModal(modal);
}

// 닉네임, 숫자 ID, 또는 프로필 주소(https://kamai.tachi.ac/u/닉네임/...)를 받는다. 형식이 틀리면 null.
function parseKtName(input) {
  const text = input.trim();
  const fromUrl = text.match(/kamai\.tachi\.ac\/u\/([^/?#\s]+)/i);
  const name = fromUrl ? decodeURIComponent(fromUrl[1]) : text;
  if (/^[a-zA-Z_-][a-zA-Z0-9_-]{2,20}$/.test(name) || /^\d{1,9}$/.test(name)) return name;
  return null;
}

// ---- 기록 정리: Kamaitachi 응답(pbs/scores + songs + charts)을 화면용으로 묶는다.
function toEntries(kind, records, songs, charts, def, config) {
  const songById = new Map(songs.map((s) => [s.id, s]));
  const chartById = new Map(charts.map((c) => [c.chartID, c]));
  return records.slice(0, LIST_SIZE).map((r) => {
    const chart = chartById.get(r.chartID) ?? {};
    const song = songById.get(r.songID) ?? chart.song ?? {};
    const diff = config.diffShort[chart.difficulty] ?? chart.difficulty ?? "?";
    return {
      kind,
      title: song.title ?? "알 수 없는 곡",
      artist: song.artist ?? "",
      diff,
      difficulty: chart.difficulty ?? "",
      level: chart.level ?? "",
      levelNum: typeof chart.levelNum === "number" ? chart.levelNum : null,
      scoreData: r.scoreData ?? {},
      rating: r.calculatedData?.[def.scoreAlg] ?? null,
      ranking: r.rankingData ?? null, // PB에만 있다
      timeAchieved: r.timeAchieved ?? null,
    };
  });
}

const levelText = (e) => (e.levelNum != null ? `${e.diff} ${e.levelNum.toFixed(1)}` : `${e.diff} ${e.level}`.trim());

function visibleOrder(session) {
  return session.entries.map((e, index) => ({ e, index })).filter(({ e }) => e.kind === session.filter).map(({ index }) => index);
}

// ---- 목록 화면
function buildListView(sessionId, session) {
  const def = GAMES[session.game];
  const { user, profile, config } = session;
  const order = visibleOrder(session);
  const rating = profile.gameStats?.ratings?.[def.profileAlg];
  const rank = profile.rankingData?.[def.profileAlg];

  const lines = order.map((index, i) => {
    const e = session.entries[index];
    const rate = e.rating != null ? ` · 레이트 ${def.formatScoreRating(e.rating)}` : "";
    return `\`${i + 1}\` **${clip(e.title, 40)}** [${levelText(e)}] · ${def.scoreText(e.scoreData)}${rate}`;
  });

  const classFields = def.classes
    .map(([key, name]) => {
      const id = profile.gameStats?.classes?.[key];
      return id ? { name, value: config.classes[key]?.get(id) ?? id, inline: true } : null;
    })
    .filter(Boolean);

  const lastPlayed = relativeTime(profile.mostRecentScore?.timeAchieved);
  const listName = FILTERS.find((f) => f.id === session.filter)?.label ?? "";

  const embed = new EmbedBuilder()
    .setAuthor({ name: `${def.label} · Kamaitachi` })
    .setTitle(user.username)
    .setURL(ktProfileUrl(user.username, session.game))
    .setColor(def.color)
    .addFields(
      { name: "레이팅", value: rating != null ? `**${def.formatRating(rating)}**` : "기록 부족", inline: true },
      {
        name: "Kamaitachi 순위",
        value: rank ? `${rank.ranking.toLocaleString("ko-KR")}위 / ${rank.outOf.toLocaleString("ko-KR")}명` : "순위 없음",
        inline: true,
      },
      {
        name: "올린 기록",
        value: `${(profile.totalScores ?? 0).toLocaleString("ko-KR")}개${lastPlayed ? `\n마지막: ${lastPlayed}` : ""}`,
        inline: true,
      },
      ...classFields,
      { name: listName, value: lines.join("\n").slice(0, 1024) || "기록이 없습니다" },
    )
    .setFooter({
      text: `${order.length > 0 ? "아래 목록에서 곡을 고르면 자세히 볼 수 있어요 · " : ""}레이팅은 Kamaitachi 계산 · 직접 올린 기록만 보여요 · SEGA 공식 서비스가 아닙니다`,
    });
  if (session.pfpUrl) embed.setThumbnail(session.pfpUrl);

  const filterRow = buildFilterRow(RG_FILTER_PREFIX, sessionId, FILTERS, session.filter);
  const picker = buildMatchPicker(
    `${RG_PICK_PREFIX}${sessionId}`,
    order.map((index, i) => {
      const e = session.entries[index];
      return {
        index,
        label: `${i + 1}. ${e.title}`,
        description: [levelText(e), def.scoreText(e.scoreData), relativeTime(e.timeAchieved)].filter(Boolean).join(" · "),
      };
    }),
    "🔎 자세히 볼 곡을 고르세요",
  );

  return { embeds: [embed], components: [filterRow, picker].filter(Boolean) };
}

// ---- 상세 화면
function buildDetailEmbed(session, e) {
  const def = GAMES[session.game];
  const sd = e.scoreData;
  const judgements = session.config.judgements
    .filter((key) => typeof sd.judgements?.[key] === "number")
    .map((key) => `${JUDGEMENT_NAMES[key] ?? key}: ${sd.judgements[key].toLocaleString("ko-KR")}`);
  const extra = [
    typeof sd.optional?.maxCombo === "number" ? `최대 콤보: ${sd.optional.maxCombo.toLocaleString("ko-KR")}` : null,
    typeof sd.optional?.fast === "number" && typeof sd.optional?.slow === "number"
      ? `FAST ${sd.optional.fast} · SLOW ${sd.optional.slow}`
      : null,
  ].filter(Boolean);

  const fields = [
    {
      name: "난이도",
      value: `${e.difficulty || e.diff} ${e.level}${e.levelNum != null ? ` (상수 ${e.levelNum.toFixed(1)})` : ""}`,
      inline: true,
    },
    { name: "기록", value: `**${def.scoreText(sd)}**`, inline: true },
    { name: "레이트", value: e.rating != null ? def.formatScoreRating(e.rating) : "없음", inline: true },
  ];
  if (judgements.length > 0) fields.push({ name: "판정", value: judgements.join("\n") });
  if (extra.length > 0) fields.push({ name: "그 밖에", value: extra.join("\n") });
  if (e.ranking?.rank) {
    fields.push({
      name: "이 곡 Kamaitachi 순위",
      value: `${e.ranking.rank.toLocaleString("ko-KR")}위 / ${e.ranking.outOf.toLocaleString("ko-KR")}명`,
    });
  }

  const embed = new EmbedBuilder()
    .setAuthor({ name: `${session.user.username} · ${def.label}` })
    .setTitle(clip(e.title, 256))
    .setColor(def.color)
    .addFields(fields);
  if (e.artist) embed.setDescription(clip(e.artist, 200));
  if (e.timeAchieved) embed.setTimestamp(new Date(e.timeAchieved));
  return embed;
}

function buildDetailView(sessionId, session, index) {
  return {
    embeds: [buildDetailEmbed(session, session.entries[index])],
    components: [
      buildDetailNavRow({
        navPrefix: RG_DETAIL_PREFIX,
        backId: `${RG_BACK_PREFIX}${sessionId}`,
        sharePrefix: RG_SHARE_PREFIX,
        sessionId,
        order: visibleOrder(session),
        index,
        unit: "곡",
      }),
    ],
  };
}

// ---- 검색
async function handleRhythmStatsModal(interaction) {
  const game = interaction.customId.slice(RG_MODAL_PREFIX.length);
  const def = GAMES[game];
  if (!def) return;

  const input = interaction.fields.getTextInputValue("kt_name");
  const name = parseKtName(input);
  const notFound = (shown) =>
    nya(`'${clip(shown, 40)}' Kamaitachi 유저를 찾을 수 없습니다.`) +
    // 주소 바로 뒤에 한글이 붙으면 디스코드가 「)에」까지 주소로 읽어 깨진다 → <주소>로 감싸 끝을 정해 준다.
    "\n마이마이 DX·츄니즘 전적은 Kamaitachi(<https://kamai.tachi.ac>)에 기록을 올린 유저만 볼 수 있어요." +
    "\n(오류 코드: STATS-009)";

  if (!name) {
    await interaction.reply({ content: notFound(input.trim() || "?"), ephemeral: true });
    return;
  }

  await deleteGamePicker(interaction);
  await interaction.deferReply({ ephemeral: true });

  const failText = (error) => {
    if (error.status === 429) return nya("지금 전적 조회 요청이 많습니다. 1분 뒤에 다시 시도해주세요.") + "\n(오류 코드: STATS-008)";
    console.error(`[${def.label} 전적]`, error.status ?? "", error.message);
    return nya("전적을 불러오는 중 오류가 발생했습니다.") + "\n(오류 코드: STATS-003)";
  };

  try {
    const user = await getKtUser(name);
    if (!user) {
      await interaction.editReply(notFound(name));
      return;
    }

    const profile = await getKtGameProfile(user.id, game);
    if (!profile) {
      await interaction.editReply(
        nya(`${user.username}님은 Kamaitachi에 ${def.label} 기록을 올리지 않았습니다.`) + "\n(오류 코드: STATS-010)",
      );
      return;
    }

    const [best, recent, config, pfpUrl] = await Promise.all([
      getKtBestPbs(user.id, game),
      getKtRecentScores(user.id, game),
      getKtGameConfig(game),
      user.customPfpLocation ? getKtPfpUrl(user.id) : null,
    ]);

    const entries = [
      ...toEntries("best", best.pbs ?? [], best.songs ?? [], best.charts ?? [], def, config),
      ...toEntries("recent", recent.scores ?? [], recent.songs ?? [], recent.charts ?? [], def, config),
    ];
    const session = { kind: "rhythm", game, user, profile, config, pfpUrl, entries, filter: "best" };
    const sessionId = createSession(session);

    await interaction.editReply({ content: null, ...buildListView(sessionId, session) });
    rememberStatsMessage(interaction);
  } catch (error) {
    await interaction.editReply(failText(error));
  }
}

// ---- 버튼·드롭다운 (처리했으면 true)
async function handleRhythmComponent(interaction) {
  const id = interaction.customId;
  if (!id.startsWith(RG_PREFIX)) return false;

  const prefix = [RG_FILTER_PREFIX, RG_PICK_PREFIX, RG_DETAIL_PREFIX, RG_BACK_PREFIX, RG_SHARE_PREFIX].find((p) =>
    id.startsWith(p),
  );
  if (!prefix) return false;

  const [sessionId, arg] = id.slice(prefix.length).split(":");
  const session = getSession(sessionId);
  if (!session || session.kind !== "rhythm") {
    await interaction.reply({ content: EXPIRED(), ephemeral: true });
    return true;
  }

  if (prefix === RG_FILTER_PREFIX) {
    session.filter = FILTERS.some((f) => f.id === arg) ? arg : "best";
    await interaction.update(buildListView(sessionId, session));
    return true;
  }

  if (prefix === RG_BACK_PREFIX) {
    await interaction.update(buildListView(sessionId, session));
    return true;
  }

  const index = Number(prefix === RG_PICK_PREFIX ? interaction.values?.[0] : arg);
  const entry = session.entries[index];
  if (!entry) {
    await interaction.reply({ content: nya("해당 기록을 찾을 수 없습니다.") + "\n(오류 코드: STATS-005)", ephemeral: true });
    return true;
  }

  if (prefix === RG_SHARE_PREFIX) {
    await interaction.reply({
      content: `📢 <@${interaction.user.id}>님이 공유한 ${GAMES[session.game].label} 기록`,
      embeds: [buildDetailEmbed(session, entry)],
      allowedMentions: { parse: [] },
    });
    return true;
  }

  await interaction.update(buildDetailView(sessionId, session, index));
  return true;
}

module.exports = {
  RG_MODAL_PREFIX,
  isRhythmGame,
  showRhythmStatsModal,
  handleRhythmStatsModal,
  handleRhythmComponent,
  // 테스트용
  parseKtName,
  toEntries,
  buildListView,
  buildDetailView,
};
