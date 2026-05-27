const { Message } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const MessageCommand = require("../../structure/MessageCommand");
const config = require("../../config");
const {
    formatRavenGuardianEmbed,
    getRavenGuardianDashboard
} = require("../../services/ravenGuardian");

const TEMP_DEBUG_USER_IDS = ['428912041143697408'];

const isPreviewAllowed = (userId) => {
    return userId === config.users.ownerId
        || config.users.developers?.includes(userId)
        || TEMP_DEBUG_USER_IDS.includes(userId);
};

const hasDashboardData = (dashboard) => {
    return Boolean(dashboard?.bossbounty || dashboard?.expedition || dashboard?.tyrant || dashboard?.tokenPriceHistory);
};

module.exports = new MessageCommand({
    command: {
        name: 'rgpreview',
        description: 'Preview the RavenGuardian dashboard embed.',
        permissions: ['SendMessages']
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {Message} message
     * @param {string[]} args
     */
    run: async (client, message, args) => {
        if (!isPreviewAllowed(message.author.id)) {
            console.log('[RavenGuardian Preview] Permission denied for user ID:', message.author.id);

            await message.reply({
                content: 'You do not have permission to use this preview command.',
                allowedMentions: { parse: [] }
            });
            return;
        }

        await message.reply({
            content: 'Fetching RavenGuardian dashboard preview...',
            allowedMentions: { parse: [] }
        });

        try {
            const dashboard = await getRavenGuardianDashboard();

            if (!hasDashboardData(dashboard)) {
                await message.channel.send({
                    content: 'RavenGuardian data is temporarily unavailable.',
                    allowedMentions: { parse: [] }
                });
                return;
            }

            if (dashboard.errors?.length) {
                console.log('[RavenGuardian Preview] Partial dashboard errors:', dashboard.errors);
            }

            await message.channel.send({
                embeds: [formatRavenGuardianEmbed(dashboard)],
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[RavenGuardian Preview] Failed to build preview:', err);

            await message.channel.send({
                content: 'RavenGuardian data is temporarily unavailable.',
                allowedMentions: { parse: [] }
            }).catch(() => null);
        }
    }
}).toJSON();
