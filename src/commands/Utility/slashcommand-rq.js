const { ChatInputCommandInteraction, EmbedBuilder } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const {
    formatUtcTime,
    getRavenGuardianDashboard
} = require("../../services/ravenGuardian");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • RavenQuest System';

const formatValue = (value) => {
    if (value === null || value === undefined || value === '') return 'Unknown';
    return String(value);
};

const bold = (value) => `**${formatValue(value)}**`;
const code = (value) => `\`${formatValue(value).replace(/`/g, "'")}\``;

const getLatestImmutable = (dashboard) => {
    const immutablePrices = dashboard?.tokenPriceHistory?.Immutable;
    return Array.isArray(immutablePrices) && immutablePrices.length ? immutablePrices[0] : null;
};

const formatPrice = (priceUSD) => {
    const price = formatValue(priceUSD);
    if (price === 'Unknown') return price;
    return price.startsWith('$') ? price : `$${price}`;
};

const formatMonolithValue = (monolith) => {
    const active = monolith?.active;
    const next = monolith?.next;

    if (active) {
        return [
            '**Active now**',
            `Ends: ${code(formatUtcTime(active.end))}`,
            `Next: ${code(formatUtcTime(next?.start))}`
        ].join('\n');
    }

    return [
        '**Not active**',
        `Next spawn: ${code(formatUtcTime(next?.start))}`
    ].join('\n');
};

const buildSections = (dashboard) => {
    const bossbounty = dashboard?.bossbounty || {};
    const tyrant = dashboard?.tyrant || {};
    const expedition = dashboard?.expedition || {};
    const feedTheMunk = dashboard?.feedTheMunk || {};
    const latestImmutable = getLatestImmutable(dashboard);

    return {
        bounty: {
            name: '🔥 Boss Bounty',
            value: [
                bold(bossbounty.boss),
                `Last update: ${code(formatUtcTime(bossbounty.updatedAt))}`
            ].join('\n')
        },
        tyrant: {
            name: '👑 Tyrant Boss',
            value: [
                bold(tyrant.tyrant),
                `Region: ${code(tyrant.region)}`,
                `Last update: ${code(formatUtcTime(tyrant.updatedAt))}`
            ].join('\n')
        },
        expedition: {
            name: '🧭 Expedition',
            value: [
                bold(expedition.expedition),
                `Region: ${code(expedition.region)}`,
                `Last update: ${code(formatUtcTime(expedition.updatedAt))}`
            ].join('\n')
        },
        monolith: {
            name: '⏳ Monolith',
            value: formatMonolithValue(dashboard?.monolith)
        },
        quest: {
            name: '🍲 Feed the Munk',
            value: [
                bold(feedTheMunk.profession),
                `Current rotation since: ${code(formatUtcTime(feedTheMunk.anchorTimeUtc))}`
            ].join('\n')
        },
        token: {
            name: '💰 QUEST Price',
            value: [
                bold(formatPrice(latestImmutable?.priceUSD)),
                `Price update: ${code(formatUtcTime(latestImmutable?.updatedAt))}`
            ].join('\n')
        }
    };
};

const buildRqEmbed = (dashboard, type) => {
    const sections = buildSections(dashboard);
    const fields = type === 'all'
        ? ['bounty', 'tyrant', 'expedition', 'monolith', 'quest', 'token'].map((key) => sections[key])
        : [sections[type]];

    const embed = new EmbedBuilder()
        .setColor(GOLD)
        .setTitle(type === 'all' ? 'RavenQuest Snapshot' : sections[type].name)
        .addFields(fields.map((field) => ({
            ...field,
            inline: false
        })))
        .setFooter({ text: FOOTER })
        .setTimestamp();

    if (type === 'all') {
        embed.setDescription('Latest RavenQuest community dashboard update.');
    }

    return embed;
};

module.exports = new ApplicationCommand({
    command: {
        name: 'rq',
        description: 'View RavenQuest rotations and daily information.',
        type: 1,
        options: [
            {
                name: 'type',
                description: 'Choose which RavenQuest section to view.',
                type: 3,
                required: true,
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
            const type = interaction.options.getString('type');
            const dashboard = await getRavenGuardianDashboard();

            await interaction.editReply({
                embeds: [buildRqEmbed(dashboard, type)],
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
