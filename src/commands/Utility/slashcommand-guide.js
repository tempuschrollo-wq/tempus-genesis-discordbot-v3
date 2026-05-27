const { ChatInputCommandInteraction, EmbedBuilder } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");

module.exports = new ApplicationCommand({
    command: {
        name: 'guide',
        description: 'Show quick Tempus Genesis server directions.',
        type: 1,
        options: []
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        const embed = new EmbedBuilder()
            .setColor('#D4AF37')
            .setTitle('Tempus Genesis Guide')
            .addFields(
                { name: 'Rules', value: '<#1184935854909690027>', inline: false },
                { name: 'Roles', value: '<#1284178665025835028>', inline: false },
                { name: 'Engagement Roles', value: '<#1301289417977368646>', inline: false },
                { name: 'Support Ticket', value: '<#1352758654172008594>', inline: false }
            )
            .setFooter({ text: 'Tempus Genesis • Community Guide' })
            .setTimestamp();

        await interaction.reply({
            embeds: [embed],
            allowedMentions: { parse: [] }
        }).catch(() => null);
    }
}).toJSON();
