const { EmbedBuilder } = require("discord.js");
const Event = require("../../structure/Event");
const config = require("../../config");
const { assignJoinRoles } = require("../../utils/RoleSystem");

module.exports = new Event({
    event: 'guildMemberAdd',
    run: async (__client__, member) => {
        await assignJoinRoles(member);

        const welcomeChannelId = config.welcomeChannelId?.trim();
        if (!welcomeChannelId) return;

        const channel = member.guild.channels.cache.get(welcomeChannelId)
            || await member.guild.channels.fetch(welcomeChannelId).catch(() => null);

        if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) return;

        const content = [
            `Hey, <@${member.id}>`,
            'Get Ready with this community server and happy play and earn!',
            '',
            `<:listtop:1287538204429258764>  Read our <#${config.rulesChannelId}>`,
            `<:listcentre:1287538149077291100>  Pick roles here <#${config.rolesChannelId}>`,
            '<:listbottom:1287538096925311108>  Explore the server <id:browse>',
            '<a:verifed:1284857656661639298>  You need to pick role for Granted Access to this server',
            '',
            'Welcome to Tempus Genesis <:tempus2:1285251855156252753>'
        ].join('\n');

        const welcomeImageUrl = config.welcomeImageUrl?.trim();
        const payload = { content };

        if (welcomeImageUrl) {
            payload.embeds = [
                new EmbedBuilder()
                    .setColor('#D4AF37')
                    .setImage(welcomeImageUrl)
                    .setFooter({ text: 'Tempus Genesis • Receptionist System' })
                    .setTimestamp()
            ];
        }

        await channel.send(payload).catch(() => null);
    }
}).toJSON();
