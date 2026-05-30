const {
    ChatInputCommandInteraction,
    EmbedBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • Stay Safe';

const CHANNELS = [
    'Website: [tempusgenesis.space](https://tempusgenesis.space)',
    'X (Twitter): [@TempusGenesisW3](https://x.com/TempusGenesisW3)',
    'Twitch: [twitch.tv/tempusgenesisw3](https://twitch.tv/tempusgenesisw3)',
    'Discord invite: [discord.gg/nwRam2xxFZ](https://discord.gg/nwRam2xxFZ)',
    'Email: tempusgenesis@gmail.com'
].join('\n');

const SAFETY = [
    'Admins and staff will never DM you first.',
    'We will never ask for your seed phrase, private key, or wallet password.',
    'We will never DM you about claims, airdrops, or "verification" links.',
    'Only trust links from the channels listed above.',
    'If someone impersonates the team, use the button below to report them.'
].map((line) => `• ${line}`).join('\n');

module.exports = new ApplicationCommand({
    command: {
        name: 'official',
        description: "TG's official channels and safety reminders.",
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

        const embed = new EmbedBuilder()
            .setColor(GOLD)
            .setTitle('Official Tempus Genesis Channels')
            .addFields(
                { name: 'Channels', value: CHANNELS, inline: false },
                { name: 'Stay safe', value: SAFETY, inline: false }
            )
            .setFooter({ text: FOOTER })
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('official_report')
                .setLabel('Report impersonation / scam')
                .setStyle(ButtonStyle.Danger)
        );

        return interaction.editReply({
            embeds: [embed],
            components: [row],
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();
