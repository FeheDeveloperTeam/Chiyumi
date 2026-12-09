// 입퇴장 알림 메시지 만들기(실제 입장·퇴장과 /입퇴장 테스트가 같이 쓴다)
// 기본: 임베드(문구 + 프로필 사진 + 선택 정보).
// 카드를 켜면 글·임베드 없이 이미지 카드 한 장만 보낸다(입퇴장 문구와 선택 정보도 카드 안에 그림).
// GIF 템플릿 테마면 움직이는 GIF, 아니면 PNG.
const { EmbedBuilder, AttachmentBuilder } = require("discord.js");
const { getWelcomeOptions, getWelcomeMessage, getWelcomeCard } = require("./guildConfig");
const { formatWelcomeMessage } = require("./welcomeFormat");
const { buildWelcomeCardImage, isPremiumTheme, FREE_THEME } = require("./welcomeCard");
const { hasWelcomeCardPass } = require("./premium");

const cardFileName = (ext) => `welcome-card.${ext}`;

// 카드 날짜는 한국 시간(UTC+9, 서머타임 없음)으로 직접 쓴다(서버 Node의 ICU에 따라 「PM」으로 나오는 일이 있어서)
const KST = 9 * 60 * 60 * 1000;
const dateFormat = {
  format: (date) => {
    const d = new Date(date.getTime() + KST);
    return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  },
};
const dateTimeFormat = {
  format: (date) => {
    const d = new Date(date.getTime() + KST);
    const h = d.getUTCHours();
    const m = String(d.getUTCMinutes()).padStart(2, "0");
    return `${dateFormat.format(date)} ${h < 12 ? "오전" : "오후"} ${h % 12 || 12}:${m}`;
  },
};

const displayNameOf = (user, member) => member?.displayName ?? user.globalName ?? user.username;

// 입퇴장 문구를 카드용 글자로: {유저}는 이름으로, 디스코드 멘션·이모지 코드·꾸밈 기호는 읽을 수 있는 글자로
function plainWelcomeMessage(template, { guild, user, member }) {
  return String(template ?? "")
    .replace(/^[ \t]*(?:#{1,3}|-#|>{1,3})[ \t]+/gm, "") // 제목(#)·작은 글씨(-#)·인용(>) 표시
    .replaceAll("{유저}", displayNameOf(user, member))
    .replaceAll("{서버}", guild.name)
    .replace(/<@!?(\d+)>/g, (_, id) => {
      const m = guild.members?.cache?.get(id);
      return `@${m?.displayName ?? (id === user.id ? displayNameOf(user, member) : "멤버")}`;
    })
    .replace(/<@&(\d+)>/g, (_, id) => `@${guild.roles?.cache?.get(id)?.name ?? "역할"}`)
    .replace(/<#(\d+)>/g, (_, id) => `#${guild.channels?.cache?.get(id)?.name ?? "채널"}`)
    .replace(/<a?:(\w+):\d+>/g, ":$1:")
    .replace(/<t:(\d+)(?::\w)?>/g, (_, sec) => dateTimeFormat.format(new Date(Number(sec) * 1000)))
    .replace(/\*\*|__|~~|\|\||`/g, "")
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$)/g, "$1$2");
}

// 카드 아래 정보 칩(켜 둔 정보만). sample: 테스트·미리보기일 때 초대자 자리에 넣을 말
function cardInfo({ guild, user, member, type, inviter, sample, options }) {
  const isJoin = type === "join";
  const now = Date.now();
  const joinedAt = member?.joinedTimestamp ?? (sample ? now : null);
  const info = [];
  if (options.showCreatedAt) info.push({ icon: "calendar", label: "계정 생성일", value: dateFormat.format(new Date(user.createdTimestamp)) });
  if (options.showJoinedAt && joinedAt) info.push({ icon: "door", label: "서버 입장일", value: dateFormat.format(new Date(joinedAt)) });
  if (isJoin && options.showInviter) {
    const name = inviter
      ? guild.members?.cache?.get(inviter.id)?.displayName ?? inviter.globalName ?? inviter.username ?? String(inviter)
      : null;
    info.push({ icon: "mail", label: "초대자", value: sample ?? name ?? "알 수 없음" });
  }
  if (!isJoin && options.showLeftAt) info.push({ icon: "clock", label: "퇴장 일시", value: dateTimeFormat.format(new Date(now)) });
  // 입장 카드는 「N번째 멤버!」 스티커가 인원을 보여 주므로 칩은 퇴장 카드에만
  if (!isJoin && options.showMemberCount) info.push({ icon: "people", label: "현재 인원", value: `${guild.memberCount}명` });
  return info;
}

// 카드 이미지 { buffer, ext }(ext: png | gif). tag: 왼쪽 위 표시(「테스트」·「미리보기」, 실제 알림은 없음)
async function buildWelcomeCardFile({ guild, user, member = null, type, inviter = null, tag = null }) {
  const options = getWelcomeOptions(guild.id);
  // GIF 템플릿인데 「입퇴장카드」 이용권이 없거나 끝났으면 크림(무료)으로 그린다(저장된 테마는 그대로 둬서 다시 이용하면 돌아옴)
  let card = getWelcomeCard(guild.id);
  if (isPremiumTheme(card.theme) && !(await hasWelcomeCardPass(guild.id))) card = { ...card, theme: FREE_THEME };
  return buildWelcomeCardImage({
    type,
    avatarUrl: (member ?? user).displayAvatarURL({ extension: "png", size: 256 }),
    displayName: displayNameOf(user, member),
    username: user.username,
    guildName: guild.name,
    memberCount: guild.memberCount,
    card,
    message: plainWelcomeMessage(getWelcomeMessage(guild.id, type), { guild, user, member }),
    info: cardInfo({ guild, user, member, type, inviter, sample: tag, options }),
    tag,
    joinedAt: member?.joinedTimestamp ?? null,
  });
}

// type: "join" | "leave". member는 있으면 쓰고(서버 닉네임·입장일), 없으면 user만.
async function buildWelcomePayload({ guild, user, member = null, type, inviter = null, test = false }) {
  const isJoin = type === "join";
  const options = getWelcomeOptions(guild.id);

  const useCard = isJoin ? options.joinCard : options.leaveCard;
  if (useCard) {
    try {
      const { buffer, ext } = await buildWelcomeCardFile({ guild, user, member, type, inviter, tag: test ? "테스트" : null });
      return { files: [new AttachmentBuilder(buffer, { name: cardFileName(ext) })] };
    } catch (err) {
      // 카드를 못 그리면 평소 모양으로라도 보낸다
      console.error("[입퇴장 카드] 그리기 실패:", err?.message ?? err);
    }
  }

  const template = getWelcomeMessage(guild.id, type);
  const description = formatWelcomeMessage(template, { user, guild }) + (test ? " *(🧪 테스트)*" : "");
  const embed = new EmbedBuilder()
    .setDescription(description)
    .setColor(isJoin ? 0xe1aa74 : 0xed4245)
    .setThumbnail(user.displayAvatarURL())
    .setTimestamp();

  const now = Math.floor(Date.now() / 1000);
  const joinedAt = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : test ? now : null;
  const fields = [];
  if (options.showCreatedAt) {
    fields.push({ name: "📅 계정 생성일", value: `<t:${Math.floor(user.createdTimestamp / 1000)}:F>`, inline: true });
  }
  if (options.showJoinedAt && joinedAt) {
    fields.push({ name: "🚪 서버 입장일", value: `<t:${joinedAt}:F>`, inline: true });
  }
  if (isJoin && options.showInviter) {
    fields.push({ name: "📨 초대자", value: test ? "(테스트)" : inviter ? `${inviter}` : "알 수 없음", inline: true });
  }
  if (!isJoin && options.showLeftAt) {
    fields.push({ name: "👋 퇴장 일시", value: `<t:${now}:F>`, inline: true });
  }
  if (options.showMemberCount) {
    fields.push({ name: "👥 현재 인원", value: `${guild.memberCount}명`, inline: true });
  }
  if (fields.length) embed.addFields(fields);
  return { embeds: [embed] };
}

module.exports = { buildWelcomePayload, buildWelcomeCardFile, plainWelcomeMessage, cardFileName };
