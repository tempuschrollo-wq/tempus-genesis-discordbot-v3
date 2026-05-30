const { ChatInputCommandInteraction, EmbedBuilder, MessageFlags } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const { hasVouched, removeVouch, getTier } = require("../../utils/ProfileStore");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • Trust Profile';

module.exports = new ApplicationCommand({
    command: {
        name: 'unvouch',
        description: 'Remove a vouch you previously gave.',
        type: 1,
        options: [
            {
                name: 'member',
                description: 'Member whose vouch you want to remove.',
                type: 6,
                required: true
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

        if (!hasVouched(interaction.user.id, target.id)) {
            return interaction.editReply({
                content: `You haven't vouched for <@${target.id}>.`,
                allowedMentions: { parse: [] }
            });
        }

        const result = removeVouch(interaction.user.id, target.id);
        const tier = getTier(result.count);

        const embed = new EmbedBuilder()
            .setColor(GOLD)
            .setTitle('Vouch Removed')
            .setDescription(`You removed your vouch for <@${target.id}>.`)
            .addFields(
                { name: 'Reputation', value: `${result.count} vouches • ${tier.name}`, inline: false }
            )
            .setFooter({ text: FOOTER })
            .setTimestamp();

        return interaction.editReply({
            embeds: [embed],
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();
