const { ChatInputCommandInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const { buildProfileEmbed, buildProfileRow } = require("../../utils/ProfileView");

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
        const embed = await buildProfileEmbed(client, interaction.guild, target);
        const row = interaction.guild ? buildProfileRow(interaction.user.id, target) : null;

        return interaction.editReply({
            embeds: [embed],
            components: row ? [row] : [],
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();
