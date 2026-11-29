// /전적검색 → 마이마이 DX·츄니즘.
//   버튼을 누르면 치유미에 올린 내 기록(fehe.dev 북마클릿, 시트 「리듬게임기록」)을 바로 보여 준다.
//   아래 「다른 멤버 기록 보기」로 서버 멤버의 공개 기록을, 「Kamaitachi로 찾기」로 Kamaitachi 공개 기록을 볼 수 있다.
//   목록(레이팅 대상곡·최근 기록) → 곡 상세(같은 메시지 안에서 전환) → 채널에 공유는 롤·발로란트와 같은 흐름이다.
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
const {
  getKtUser,
  getKtGameProfile,
  getKtBestPbs,
  getKtRecentScores,
  getKtGameConfig,
  ktProfileUrl,
  getKtPfpUrl,
} = require("./kamaitachi");
const { getRhythmRecord, UPLOAD_GUIDE_URL } = require("./rhythmRecords");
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
const RG_USER_PREFIX = "stats-ruser:"; // 뒤에 게임 ID (다른 멤버 고르기)
const RG_KT_PREFIX = "stats-rkt:"; // 뒤에 게임 ID (Kamaitachi 닉네임 입력 창)
const KT_LIST_SIZE = 10;
const OWN_LIST_SIZE = 15;

const KT_FILTERS = [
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
    // 치유미 기록: 신곡(최신 버전) 15 + 구곡 35
    ownFilters: [
      { id: "old", label: "구곡 베스트 35" },
      { id: "new", label: "신곡 베스트 15" },
      { id: "recent", label: "최근 기록" },
    ],
    diffShort: { basic: "BAS", advanced: "ADV", expert: "EXP", master: "MAS", remaster: "Re:MAS" },
    diffLong: { basic: "Basic", advanced: "Advanced", expert: "Expert", master: "Master", remaster: "Re:Master" },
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
    // 치유미 기록: 베스트 30 + 신곡 20 (CHUNITHM-NET 레이팅 대상곡 페이지 그대로)
    ownFilters: [
      { id: "old", label: "베스트 30" },
      { id: "new", label: "신곡 20" },
      { id: "recent", label: "최근 기록" },
    ],
    diffShort: { basic: "BAS", advanced: "ADV", expert: "EXP", master: "MAS", ultima: "ULT" },
    diffLong: { basic: "BASIC", advanced: "ADVANCED", expert: "EXPERT", master: "MASTER", ultima: "ULTIMA" },
    scoreText(sd) {
      const note = CHUNI_NOTE_LAMP[sd.noteLamp] ?? sd.noteLamp;
      // CLEAR는 기본이라 생략하고, HARD 이상 게이지나 실패만 적는다. 모르면(null) 안 적는다.
      const clear = !sd.clearLamp || sd.clearLamp === "CLEAR" ? "" : sd.clearLamp === "FAILED" ? "실패" : sd.clearLamp;
      return [Number(sd.score).toLocaleString("ko-KR"), sd.grade, note, clear].filter(Boolean).join(" ");
    },
  },
};

const isRhythmGame = (game) => Object.hasOwn(GAMES, game);

const EXPIRED = () => nya("전적 정보가 만료되었습니다. 다시 검색해주세요.") + "\n(오류 코드: STATS-004)";
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// ---- 공통 아래쪽 줄: 다른 멤버 기록 보기 + Kamaitachi로 찾기 + 기록 올리는 방법
function buildExtraRows(game) {
  return [
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`${RG_USER_PREFIX}${game}`)
        .setPlaceholder("👥 다른 멤버의 기록 보기")
        .setMinValues(1)
        .setMaxValues(1),
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`${RG_KT_PREFIX}${game}`).setLabel("🔎 Kamaitachi로 찾기").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setLabel("📤 기록 올리는 방법").setStyle(ButtonStyle.Link).setURL(UPLOAD_GUIDE_URL),
    ),
  ];
}

function showRhythmStatsModal(interaction, game) {
  const def = GAMES[game];
  const modal = new ModalBuilder().setCustomId(`${RG_MODAL_PREFIX}${game}`).setTitle(`${def.label} 전적 검색 (Kamaitachi)`);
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
  return interaction.showModal(modal);
}

// 닉네임, 숫자 ID, 또는 프로필 주소(https://kamai.tachi.ac/u/닉네임/...)를 받는다. 형식이 틀리면 null.
function parseKtName(input) {
  const text = input.trim();
  const fromUrl = text.match(/kamai\.tachi\.ac\/u\/([^/?#\s]+)/i);
  const name = fromUrl ? decodeURIComponent(fromUrl[1]) : text;
  if (/^[a-zA-Z_-][a-zA-Z0-9_-]{2,20}$/.test(name) || /^\d{1,9}$/.test(name)) return name;
  return null;
}

// ---- 기록 정리 (Kamaitachi): 응답(pbs/scores + songs + charts)을 화면용으로 묶는다.
function toEntries(kind, records, songs, charts, def, config) {
  const songById = new Map(songs.map((s) => [s.id, s]));
  const chartById = new Map(charts.map((c) => [c.chartID, c]));
  return records.slice(0, KT_LIST_SIZE).map((r) => {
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
      constEstimated: false,
      scoreData: r.scoreData ?? {},
      rating: r.calculatedData?.[def.scoreAlg] ?? null,
      ranking: r.rankingData ?? null, // PB에만 있다
      timeAchieved: r.timeAchieved ?? null,
    };
  });
}

// ---- 기록 정리 (치유미): 시트에 적힌 요약을 같은 모양으로 바꾼다.
function ownEntries(game, data) {
  const def = GAMES[game];
  const conv = (kind) => (e) => {
    const dx = game === "maimaidx" && e.ty === "dx" ? "DX " : "";
    return {
      kind,
      title: e.t || "알 수 없는 곡",
      artist: e.a || "",
      diff: `${dx}${def.diffShort[e.d] ?? e.d}`,
      difficulty: `${dx}${def.diffLong[e.d] ?? e.d}`,
      level: e.lv || "",
      levelNum: typeof e.c === "number" ? e.c : null,
      constEstimated: Boolean(e.ce),
      scoreData:
        game === "maimaidx"
          ? { percent: e.s, grade: e.g, lamp: e.l }
          : { score: e.s, grade: e.g, noteLamp: e.l, clearLamp: e.cl ?? null },
      rating: typeof e.r === "number" ? e.r : null,
      ranking: null,
      timeAchieved: e.at || null,
    };
  };
  const best = Array.isArray(data.best) ? data.best : [];
  return [
    ...best.filter((e) => !e.n).map(conv("old")),
    ...best.filter((e) => e.n).map(conv("new")),
    ...(Array.isArray(data.recent) ? data.recent : []).map(conv("recent")),
  ];
}

const levelText = (e) =>
  e.levelNum != null ? `${e.diff} ${e.levelNum.toFixed(1)}${e.constEstimated ? "?" : ""}` : `${e.diff} ${e.level}`.trim();

function visibleOrder(session) {
  return session.entries.map((e, index) => ({ e, index })).filter(({ e }) => e.kind === session.filter).map(({ index }) => index);
}

function listLines(session, order, def) {
  const lines = [];
  let length = 0;
  order.forEach((index, i) => {
    const e = session.entries[index];
    const rate = e.rating != null ? ` · 레이트 ${def.formatScoreRating(e.rating)}` : "";
    const line = `\`${i + 1}\` **${clip(e.title, 30)}** [${levelText(e)}] · ${def.scoreText(e.scoreData)}${rate}`;
    if (length + line.length + 1 > 1000) return; // 칸 한도(1024자) 안에서 자른다
    lines.push(line);
    length += line.length + 1;
  });
  return lines;
}

function buildPicker(sessionId, session, order, def) {
  return buildMatchPicker(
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
}

// ---- 목록 화면 (Kamaitachi)
function buildKtListView(sessionId, session) {
  const def = GAMES[session.game];
  const { user, profile, config } = session;
  const order = visibleOrder(session);
  const rating = profile.gameStats?.ratings?.[def.profileAlg];
  const rank = profile.rankingData?.[def.profileAlg];

  const classFields = def.classes
    .map(([key, name]) => {
      const id = profile.gameStats?.classes?.[key];
      return id ? { name, value: config.classes[key]?.get(id) ?? id, inline: true } : null;
    })
    .filter(Boolean);

  const lastPlayed = relativeTime(profile.mostRecentScore?.timeAchieved);
  const listName = KT_FILTERS.find((f) => f.id === session.filter)?.label ?? "";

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
      { name: listName, value: listLines(session, order, def).join("\n") || "기록이 없습니다" },
    )
    .setFooter({
      text: `${order.length > 0 ? "아래 목록에서 곡을 고르면 자세히 볼 수 있어요 · " : ""}레이팅은 Kamaitachi 계산 · 직접 올린 기록만 보여요 · SEGA 공식 서비스가 아닙니다`,
    });
  if (session.pfpUrl) embed.setThumbnail(session.pfpUrl);

  const filterRow = buildFilterRow(RG_FILTER_PREFIX, sessionId, KT_FILTERS, session.filter);
  const picker = buildPicker(sessionId, session, order, def);
  return { embeds: [embed], components: [filterRow, picker, ...buildExtraRows(session.game)].filter(Boolean) };
}

// ---- 목록 화면 (치유미에 올린 기록)
function buildOwnListView(sessionId, session) {
  const def = GAMES[session.game];
  const { record } = session;
  const player = record.data.player || {};
  const order = visibleOrder(session);
  const filter = def.ownFilters.find((f) => f.id === session.filter);

  const officialRating = typeof player.rating === "number" ? player.rating : null;
  const ratingText =
    officialRating != null
      ? `**${def.formatRating(officialRating)}**`
      : typeof player.computed === "number"
        ? `**${def.formatRating(player.computed)}** (계산)`
        : "기록 부족";

  // 목록 이름 옆에 대상곡 레이트 합(마이마이)·평균(츄니즘)을 붙여 어디서 레이팅이 나오는지 보이게 한다.
  let listName = filter?.label ?? "";
  if (session.filter !== "recent") {
    const rated = order.map((i) => session.entries[i].rating).filter((r) => typeof r === "number");
    if (rated.length > 0) {
      const sum = rated.reduce((a, b) => a + b, 0);
      listName += session.game === "maimaidx" ? ` · 합 ${Math.round(sum).toLocaleString("ko-KR")}` : ` · 평균 ${(sum / rated.length).toFixed(2)}`;
    }
  }

  const classFields =
    session.game === "maimaidx"
      ? [
          player.dan ? { name: "단", value: player.dan, inline: true } : null,
          player.cls ? { name: "매칭 클래스", value: player.cls, inline: true } : null,
        ]
      : [player.dan ? { name: "클래스 엠블럼", value: player.dan, inline: true } : null];

  const uploaded = relativeTime(record.uploadedAt);
  const visibleOrderShown = order.slice(0, OWN_LIST_SIZE);

  const embed = new EmbedBuilder()
    .setAuthor({ name: `${def.label} · ${record.discordName || "치유미 기록"}` })
    .setTitle(player.name || record.discordName || "플레이어")
    .setColor(def.color)
    .addFields(
      { name: "레이팅", value: ratingText, inline: true },
      {
        name: "기록한 보면",
        value: `${(record.data.chartCount ?? 0).toLocaleString("ko-KR")}개${uploaded ? `\n올린 때: ${uploaded}` : ""}`,
        inline: true,
      },
      ...classFields.filter(Boolean),
      {
        name: listName + (order.length > OWN_LIST_SIZE ? ` (위 ${OWN_LIST_SIZE}곡)` : ""),
        value: listLines(session, visibleOrderShown, def).join("\n") || "기록이 없습니다",
      },
    )
    .setFooter({
      text:
        `${visibleOrderShown.length > 0 ? "아래 목록에서 곡을 고르면 자세히 볼 수 있어요 · " : ""}` +
        "치유미에 올린 때 기준 · 레이트는 arcade-songs 보면 상수로 계산(? = 상수 미확정) · SEGA 공식 서비스가 아닙니다",
    });

  // 곡이 하나도 없는 목록(예: 신곡을 아직 안 침)의 버튼은 숨긴다.
  const filters = def.ownFilters.filter((f) => f.id === session.filter || session.entries.some((e) => e.kind === f.id));
  const filterRow = buildFilterRow(RG_FILTER_PREFIX, sessionId, filters, session.filter);
  const picker = buildPicker(sessionId, session, visibleOrderShown, def);
  return { embeds: [embed], components: [filterRow, picker, ...buildExtraRows(session.game)].filter(Boolean) };
}

const buildListView = (sessionId, session) =>
  session.source === "own" ? buildOwnListView(sessionId, session) : buildKtListView(sessionId, session);

// ---- 상세 화면
function buildDetailEmbed(session, e) {
  const def = GAMES[session.game];
  const sd = e.scoreData;
  const judgements = (session.config?.judgements ?? [])
    .filter((key) => typeof sd.judgements?.[key] === "number")
    .map((key) => `${JUDGEMENT_NAMES[key] ?? key}: ${sd.judgements[key].toLocaleString("ko-KR")}`);
  const extra = [
    typeof sd.optional?.maxCombo === "number" ? `최대 콤보: ${sd.optional.maxCombo.toLocaleString("ko-KR")}` : null,
    typeof sd.optional?.fast === "number" && typeof sd.optional?.slow === "number"
      ? `FAST ${sd.optional.fast} · SLOW ${sd.optional.slow}`
      : null,
  ].filter(Boolean);

  const constText = e.levelNum != null ? ` (상수 ${e.levelNum.toFixed(1)}${e.constEstimated ? ", 미확정" : ""})` : "";
  const fields = [
    { name: "난이도", value: `${e.difficulty || e.diff} ${e.level}${constText}`.trim(), inline: true },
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

  const owner = session.source === "own" ? session.record.data.player?.name || session.record.discordName : session.user.username;
  const embed = new EmbedBuilder()
    .setAuthor({ name: `${owner} · ${def.label}` })
    .setTitle(clip(e.title, 256))
    .setColor(def.color)
    .addFields(fields);
  if (e.artist) embed.setDescription(clip(e.artist, 200));
  if (e.timeAchieved) embed.setTimestamp(new Date(e.timeAchieved));
  return embed;
}

function buildDetailView(sessionId, session, index) {
  const order = visibleOrder(session);
  return {
    embeds: [buildDetailEmbed(session, session.entries[index])],
    components: [
      buildDetailNavRow({
        navPrefix: RG_DETAIL_PREFIX,
        backId: `${RG_BACK_PREFIX}${sessionId}`,
        sharePrefix: RG_SHARE_PREFIX,
        sessionId,
        order: session.source === "own" ? order.slice(0, OWN_LIST_SIZE) : order,
        index,
        unit: "곡",
      }),
    ],
  };
}

// ---- 치유미 기록 보여 주기
function ownSession(game, record) {
  const entries = ownEntries(game, record.data);
  const first = GAMES[game].ownFilters.find((f) => entries.some((e) => e.kind === f.id))?.id ?? "old";
  return { kind: "rhythm", source: "own", game, record, entries, filter: first, config: { judgements: [] } };
}

function buildNoRecordView(game, isSelf, name) {
  const def = GAMES[game];
  const embed = new EmbedBuilder()
    .setColor(def.color)
    .setTitle(isSelf ? `아직 올린 ${def.label} 기록이 없어요` : `${name}님은 ${def.label} 기록을 올리지 않았어요`)
    .setDescription(
      [
        "maimai DX NET·CHUNITHM-NET(인터내셔널) 기록을 북마크 한 번으로 치유미에 올릴 수 있어요.",
        "1. 아래 「📤 기록 올리는 방법」에서 디스코드로 로그인하고 북마크를 만들어요.",
        "2. maimai DX NET·CHUNITHM-NET에 로그인한 화면에서 그 북마크를 눌러요.",
        "3. 뜨는 창에서 「저장」을 누르면 끝이에요.",
        "",
        "다른 멤버의 기록을 보거나, Kamaitachi 닉네임으로 찾을 수도 있어요.",
      ].join("\n"),
    );
  return { content: null, embeds: [embed], components: buildExtraRows(game) };
}

// 게임 고르기 버튼(마이마이 DX·츄니즘)을 눌렀을 때: 내 기록을 바로 보여 준다.
async function handleRhythmGameButton(interaction, game) {
  await interaction.deferReply({ ephemeral: true });
  await deleteGamePicker(interaction);
  try {
    const record = await getRhythmRecord(interaction.user.id, game, interaction.user.id);
    if (!record || record.hidden) {
      await interaction.editReply(buildNoRecordView(game, true));
    } else {
      const session = ownSession(game, record);
      const sessionId = createSession(session);
      await interaction.editReply({ content: null, ...buildListView(sessionId, session) });
    }
    rememberStatsMessage(interaction);
  } catch (error) {
    console.error(`[${GAMES[game].label} 기록]`, error.message);
    await interaction.editReply(nya("기록을 불러오는 중 오류가 발생했습니다.") + "\n(오류 코드: STATS-003)");
  }
}

// ---- 검색 (Kamaitachi)
async function handleRhythmStatsModal(interaction) {
  const game = interaction.customId.slice(RG_MODAL_PREFIX.length);
  const def = GAMES[game];
  if (!def) return;

  const input = interaction.fields.getTextInputValue("kt_name");
  const name = parseKtName(input);
  const notFound = (shown) =>
    nya(`'${clip(shown, 40)}' Kamaitachi 유저를 찾을 수 없습니다.`) +
    // 주소 바로 뒤에 한글이 붙으면 디스코드가 「)에」까지 주소로 읽어 깨진다 → <주소>로 감싸 끝을 정해 준다.
    "\nKamaitachi(<https://kamai.tachi.ac>)에 기록을 올린 유저만 찾을 수 있어요. Kamaitachi 계정이 없으면 치유미에 직접 올려 주세요: <" +
    UPLOAD_GUIDE_URL +
    ">\n(오류 코드: STATS-009)";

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
    const session = { kind: "rhythm", source: "kt", game, user, profile, config, pfpUrl, entries, filter: "best" };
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

  // 세션이 필요 없는 것: Kamaitachi 입력 창, 다른 멤버 고르기
  if (id.startsWith(RG_KT_PREFIX)) {
    const game = id.slice(RG_KT_PREFIX.length);
    if (!isRhythmGame(game)) return false;
    await showRhythmStatsModal(interaction, game);
    return true;
  }
  if (id.startsWith(RG_USER_PREFIX)) {
    const game = id.slice(RG_USER_PREFIX.length);
    if (!isRhythmGame(game)) return false;
    const targetId = interaction.values?.[0];
    const target = interaction.users?.get(targetId);
    const targetName = interaction.members?.get(targetId)?.displayName || target?.globalName || target?.username || "그 멤버";
    let record;
    try {
      record = targetId ? await getRhythmRecord(targetId, game, interaction.user.id) : null;
    } catch (error) {
      console.error(`[${GAMES[game].label} 기록]`, error.message);
      await interaction.reply({ content: nya("기록을 불러오는 중 오류가 발생했습니다.") + "\n(오류 코드: STATS-003)", ephemeral: true });
      return true;
    }
    if (!record || record.hidden) {
      await interaction.reply({
        content:
          nya(`${targetName}님의 ${GAMES[game].label} 기록이 없거나 비공개입니다.`) +
          "\n기록은 본인이 치유미에 올리고 공개로 둔 경우에만 볼 수 있어요.\n(오류 코드: STATS-011)",
        ephemeral: true,
        allowedMentions: { parse: [] },
      });
      return true;
    }
    const session = ownSession(game, { ...record, discordName: targetName });
    const sessionId = createSession(session);
    await interaction.update(buildListView(sessionId, session));
    return true;
  }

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
    const filters = session.source === "own" ? GAMES[session.game].ownFilters : KT_FILTERS;
    session.filter = filters.some((f) => f.id === arg) ? arg : filters[0].id;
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
  handleRhythmGameButton,
  showRhythmStatsModal,
  handleRhythmStatsModal,
  handleRhythmComponent,
  // 테스트용
  parseKtName,
  toEntries,
  ownEntries,
  ownSession,
  buildListView,
  buildDetailView,
  buildNoRecordView,
};
