// 입퇴장 알림 메시지 만들기(실제 입장·퇴장과 /입퇴장 테스트가 같이 쓴다)
// 기본: 임베드(문구 + 프로필 사진 + 선택 정보). 카드를 켜면 같은 임베드에 이미지 카드를 크게 붙인다(프로필은 카드 안으로).
const { EmbedBuilder, AttachmentBuilder } = require("discord.js");
const { getWelcomeOptions, getWelcomeMessage, getWelcomeCard } = require("./guildConfig");
const { formatWelcomeMessage } = require("./welcomeFormat");
const { buildWelcomeCardImage } = require("./welcomeCard");

const CARD_FILE = "welcome-card.png";

// type: "join" | "leave". member는 있으면 쓰고(서버 닉네임·입장일), 없으면 user만.
// extra: { inviter, test }
async function buildWelcomePayload({ guild, user, member = null, type, inviter = null, test = false }) {
  const isJoin = type === "join";
  const options = getWelcomeOptions(guild.id);
  const template = getWelcomeMessage(guild.id, type);
  const description = formatWelcomeMessage(template, { user, guild }) + (test ? " *(🧪 테스트)*" : "");

  const embed = new EmbedBuilder()
    .setDescription(description)
    .setColor(isJoin ? 0xe1aa74 : 0xed4245)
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

  const useCard = isJoin ? options.joinCard : options.leaveCard;
  if (useCard) {
    try {
      const png = await buildWelcomeCardImage({
        type,
        avatarUrl: (member ?? user).displayAvatarURL({ extension: "png", size: 256 }),
        displayName: member?.displayName ?? user.globalName ?? user.username,
        username: user.username,
        guildName: guild.name,
        memberCount: guild.memberCount,
        card: getWelcomeCard(guild.id),
      });
      embed.setImage(`attachment://${CARD_FILE}`);
      return { embeds: [embed], files: [new AttachmentBuilder(png, { name: CARD_FILE })] };
    } catch (err) {
      // 카드를 못 그리면 평소 모양으로라도 보낸다
      console.error("[입퇴장 카드] 그리기 실패:", err?.message ?? err);
    }
  }
  embed.setThumbnail(user.displayAvatarURL());
  return { embeds: [embed] };
}

module.exports = { buildWelcomePayload, CARD_FILE };
