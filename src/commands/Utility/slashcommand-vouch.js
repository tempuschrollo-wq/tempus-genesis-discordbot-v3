const { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const { hasVouched, addVouch, getTier } = require("../../utils/ProfileStore");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • Trust Profile';

module.exports = new ApplicationCommand({
    command: {
        name: 'vouch',
        description: 'Vouch for a member you trust.',
        type: 1,
        options: [
            {
                name: 'member',
                description: 'Member you want to vouch for.',
                type: 6,
                required: true
            },
            {
                name: 'reason',
                description: 'Why you trust them.',
                type: 3,
                required: false,
                max_length: 200
            }
        ]
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const target = interaction.options.getUser('member');
        const reason = interaction.options.getString('reason') || null;

        if (target.bot) {
            return interaction.editReply({
                content: "You can't vouch for a bot.",
                allowedMentions: { parse: [] }
            });
        }

        if (target.id === interaction.user.id) {
            return interaction.editReply({
                content: "You can't vouch for yourself.",
                allowedMentions: { parse: [] }
            });
        }

        if (hasVouched(interaction.user.id, target.id)) {
            return interaction.editReply({
                content: `You've already vouched for <@${target.id}>.`,
                allowedMentions: { parse: [] }
            });
        }

        const result = addVouch(interaction.user.id, target.id, reason);
        const tier = getTier(result.count);

        const embed = new EmbedBuilder()
            .setColor(GOLD)
            .setTitle('Vouch Added')
            .setDescription(`You vouched for <@${target.id}>.`)
            .addFields(
                { name: 'Reputation', value: `${result.count} vouches • ${tier.name}`, inline: false }
            )
            .setFooter({ text: FOOTER })
            .setTimestamp();

        if (reason) {
            embed.addFields({ name: 'Reason', value: reason, inline: false });
        }

        return interaction.editReply({
            embeds: [embed],
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();
