const { ChatInputCommandInteraction, EmbedBuilder } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const { getVouches, getTier } = require("../../utils/ProfileStore");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • Trust Profile';
const MAX_VOUCHERS_SHOWN = 10;
const MAX_ROLES_SHOWN = 10;

module.exports = new ApplicationCommand({
    command: {
        name: 'profile',
        description: "View a member's Tempus Genesis trust profile.",
        type: 1,
        options: [
            {
                name: 'member',
                description: 'Whose profile to view (defaults to you).',
                type: 6,
                required: false
            }
        ]
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        await interaction.deferReply();

        const target = interaction.options.getUser('member') || interaction.user;
        const member = await interaction.guild?.members.fetch(target.id).catch(() => null);

        const vouches = getVouches(target.id);
        const count = vouches.voucherIds.length;
        const tier = getTier(count);

        const embed = new EmbedBuilder()
            .setColor(GOLD)
            .setTitle(`${member?.displayName || target.username}`)
            .setThumbnail(target.displayAvatarURL())
            .setFooter({ text: FOOTER })
            .setTimestamp();

        if (member?.joinedTimestamp) {
            const joinedSeconds = Math.floor(member.joinedTimestamp / 1000);
            embed.addFields({ name: 'Joined', value: `<t:${joinedSeconds}:R>`, inline: false });
        }

        if (member) {
            const roleNames = member.roles.cache
                .filter((role) => role.id !== interaction.guild.id)
                .sort((a, b) => b.position - a.position)
                .map((role) => role.name);

            if (roleNames.length) {
                const shown = roleNames.slice(0, MAX_ROLES_SHOWN);
                let value = shown.join(', ');
                if (roleNames.length > MAX_ROLES_SHOWN) {
                    value += ` and ${roleNames.length - MAX_ROLES_SHOWN} more`;
                }
                embed.addFields({ name: 'Game Roles', value, inline: false });
            }
        }

        embed.addFields({ name: 'Reputation', value: `${count} vouches • ${tier.name}`, inline: false });

        let vouchedBy = 'No vouches yet';
        if (count > 0) {
            const shown = vouches.voucherIds.slice(0, MAX_VOUCHERS_SHOWN);
            vouchedBy = shown.map((id) => `<@${id}>`).join(', ');
            if (count > MAX_VOUCHERS_SHOWN) {
                vouchedBy += ` and ${count - MAX_VOUCHERS_SHOWN} more`;
            }
        }
        embed.addFields({ name: 'Vouched by', value: vouchedBy, inline: false });

        return interaction.editReply({
            embeds: [embed],
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();
