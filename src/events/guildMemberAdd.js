const { Events } = require("discord.js");
const { getJoinChannelId, getWelcomeOptions, getRaidConfig } = require("../utils/guildConfig");
const { buildWelcomePayload } = require("../utils/welcomeMessage");
const { findUsedInvite } = require("../utils/inviteTracker");
const { checkRaid } = require("../utils/raidDetector");

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    // 레이드 감지는 입장 알림 설정과 무관하게 항상 실행
    await checkRaid(member, getRaidConfig(member.guild.id));

    const options = getWelcomeOptions(member.guild.id);
    if (!options.joinEnabled) return;

    const channelId = getJoinChannelId(member.guild.id);
    if (!channelId) return;

    const channel = member.guild.channels.cache.get(channelId);
    if (!channel) return;

    const inviter = options.showInviter ? await findUsedInvite(member.guild) : null;
    const payload = await buildWelcomePayload({ guild: member.guild, user: member.user, member, type: "join", inviter });
    await channel.send(payload).catch(() => {});
  },
};
