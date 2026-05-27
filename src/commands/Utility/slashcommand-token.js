const { ChatInputCommandInteraction, EmbedBuilder } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");

const REQUEST_TIMEOUT_MS = 15000;
const SIMPLE_PRICE_URL = 'https://api.coingecko.com/api/v3/simple/price?ids=ethereum,solana,immutable-x,ronin&vs_currencies=usd&include_24hr_change=true';
const QUEST_CONTRACT = '0x1fc122fe8b6fa6b8598799baf687539b5d3b2783';
const QUEST_PLATFORMS = ['immutable-zkevm', 'ethereum', 'immutable'];

const fetchJson = async (url) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(url, {
            headers: {
                Accept: 'application/json',
                'User-Agent': 'Mozilla/5.0'
            },
            signal: controller.signal
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
        }

        return await response.json();
    } finally {
        clearTimeout(timeout);
    }
};

const getSimpleToken = (data, id) => {
    return {
        price: data?.[id]?.usd,
        change24h: data?.[id]?.usd_24h_change
    };
};

const fetchCoreTokenPrices = async () => {
    try {
        return await fetchJson(SIMPLE_PRICE_URL);
    } catch (err) {
        console.warn('[Token Command] CoinGecko core token source failed:', err?.message || err);
        return null;
    }
};

const fetchQuestPrice = async () => {
    for (const platform of QUEST_PLATFORMS) {
        const url = `https://api.coingecko.com/api/v3/simple/token_price/${platform}?contract_addresses=${QUEST_CONTRACT}&vs_currencies=usd&include_24hr_change=true`;

        try {
            const data = await fetchJson(url);
            const normalizedContract = QUEST_CONTRACT.toLowerCase();
            const tokenData = data?.[normalizedContract];

            if (tokenData) {
                return {
                    price: tokenData.usd,
                    change24h: tokenData.usd_24h_change
                };
            }

            console.warn('[Token Command] CoinGecko QUEST source returned no token data:', platform);
        } catch (err) {
            console.warn('[Token Command] CoinGecko QUEST source failed:', platform, err?.message || err);
        }
    }

    return null;
};

const formatUsd = (value) => {
    if (typeof value !== 'number' || Number.isNaN(value)) return 'Unknown';

    return `$${value.toLocaleString('en-US', {
        maximumFractionDigits: value >= 1 ? 2 : 8
    })}`;
};

const formatChange = (value) => {
    if (typeof value !== 'number' || Number.isNaN(value)) return 'Unknown';
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
};

const formatTokenField = (token) => {
    return [
        `Price: ${formatUsd(token?.price)}`,
        `24h: ${formatChange(token?.change24h)}`
    ].join('\n');
};

module.exports = new ApplicationCommand({
    command: {
        name: 'token',
        description: 'Show a Web3 token price snapshot.',
        type: 1,
        options: []
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        await interaction.deferReply();

        try {
            const [corePrices, questPrice] = await Promise.all([
                fetchCoreTokenPrices(),
                fetchQuestPrice()
            ]);

            const tokens = {
                ETH: getSimpleToken(corePrices, 'ethereum'),
                SOL: getSimpleToken(corePrices, 'solana'),
                IMX: getSimpleToken(corePrices, 'immutable-x'),
                RON: getSimpleToken(corePrices, 'ronin'),
                QUEST: questPrice
            };

            const embed = new EmbedBuilder()
                .setColor('#D4AF37')
                .setTitle('Web3 Token Snapshot')
                .addFields(
                    { name: 'ETH', value: formatTokenField(tokens.ETH), inline: true },
                    { name: 'SOL', value: formatTokenField(tokens.SOL), inline: true },
                    { name: 'IMX', value: formatTokenField(tokens.IMX), inline: true },
                    { name: 'RON', value: formatTokenField(tokens.RON), inline: true },
                    { name: 'QUEST', value: formatTokenField(tokens.QUEST), inline: true }
                )
                .setFooter({ text: 'Tempus Genesis • Token Snapshot' })
                .setTimestamp();

            await interaction.editReply({
                embeds: [embed],
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.warn('[Token Command] Unexpected CoinGecko failure:', err?.message || err);

            const embed = new EmbedBuilder()
                .setColor('#D4AF37')
                .setTitle('Web3 Token Snapshot')
                .addFields(
                    { name: 'ETH', value: formatTokenField(null), inline: true },
                    { name: 'SOL', value: formatTokenField(null), inline: true },
                    { name: 'IMX', value: formatTokenField(null), inline: true },
                    { name: 'RON', value: formatTokenField(null), inline: true },
                    { name: 'QUEST', value: formatTokenField(null), inline: true }
                )
                .setFooter({ text: 'Tempus Genesis • Token Snapshot' })
                .setTimestamp();

            await interaction.editReply({
                embeds: [embed],
                allowedMentions: { parse: [] }
            }).catch(() => null);
        }
    }
}).toJSON();
