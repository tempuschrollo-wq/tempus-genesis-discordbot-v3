const { ChatInputCommandInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const {
    formatRavenGuardianSectionEmbed,
    getRavenGuardianDashboard,
    getRavenGuardianSectionDashboard,
    logRavenGuardianDashboardSummary
} = require("../../services/ravenGuardian");

module.exports = new ApplicationCommand({
    command: {
        name: 'rq',
        description: 'View RavenQuest rotations and daily information.',
        type: 1,
        options: [
            {
                name: 'type',
                description: 'Section to view. Defaults to the full snapshot.',
                type: 3,
                required: false,
                choices: [
                    { name: 'all', value: 'all' },
                    { name: 'monolith', value: 'monolith' },
                    { name: 'quest', value: 'quest' },
                    { name: 'expedition', value: 'expedition' },
                    { name: 'tyrant', value: 'tyrant' },
                    { name: 'bounty', value: 'bounty' }
                ]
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

        try {
            // type is optional: bare /rq and /rq all both show the full snapshot.
            const type = interaction.options.getString('type') || 'all';
            const dashboard = type === 'all'
                ? await getRavenGuardianDashboard()
                : await getRavenGuardianSectionDashboard(type);

            if (type === 'all') {
                logRavenGuardianDashboardSummary(dashboard, `/rq ${type}`);
            }

            await interaction.editReply({
                embeds: [formatRavenGuardianSectionEmbed(dashboard, type)],
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[RQ Command] RavenGuardian dashboard unavailable:', err);

            await interaction.editReply({
                content: 'RavenGuardian data is temporarily unavailable.',
                allowedMentions: { parse: [] }
            }).catch(() => null);
        }
    }
}).toJSON();
