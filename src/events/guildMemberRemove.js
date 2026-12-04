const { Events } = require("discord.js");
const { getLeaveChannelId, getWelcomeOptions } = require("../utils/guildConfig");
const { buildWelcomePayload } = require("../utils/welcomeMessage");

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(member) {
    const options = getWelcomeOptions(member.guild.id);
    if (!options.leaveEnabled) return;

    const channelId = getLeaveChannelId(member.guild.id);
    if (!channelId) return;

    const channel = member.guild.channels.cache.get(channelId);
    if (!channel) return;

    const payload = await buildWelcomePayload({ guild: member.guild, user: member.user, member, type: "leave" });
    await channel.send(payload).catch(() => {});
  },
};
