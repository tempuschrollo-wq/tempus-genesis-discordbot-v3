const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder
} = require("discord.js");
const Event = require("../../structure/Event");
const config = require("../../config");

const STICKY_COOLDOWN_MS = 45000;
const stickyState = {
    general: {
        lastMessageId: null,
        lastUpdatedAt: 0
    },
    trade: {
        lastMessageId: null,
        lastUpdatedAt: 0
    }
};

const canUpdateSticky = (key) => {
    return Date.now() - stickyState[key].lastUpdatedAt >= STICKY_COOLDOWN_MS;
};

const deletePreviousSticky = async (channel, key) => {
    const lastMessageId = stickyState[key].lastMessageId;
    if (!lastMessageId) return;

    const stickyMessage = await channel.messages.fetch(lastMessageId).catch(() => null);
    if (stickyMessage) await stickyMessage.delete().catch(() => null);
};

const sendGeneralSticky = async (channel) => {
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('✦ Community Reminder')
        .setDescription([
        `Please follow the rules in <#${config.rulesChannelId}>.`,
        `New members, please pick your roles in <#${config.selfRolesChannelId}>.`,
        '',
        'Thank you for keeping Tempus Genesis clean and safe.'
        ].join('\n'))
        .setFooter({ text: 'Tempus Genesis • Community System' })
        .setTimestamp();

    return channel.send({ embeds: [embed] });
};

const sendTradeSticky = async (channel) => {
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('Trade Access')
        .setDescription([
            'React this message to gain access.',
            '',
            `1. Only use tag <@&${config.tradeRoleId}>`,
            '2. Always double check with who you doing trade',
            '3. RMT trade will only allowed with middleman helps, otherwise dont cry if you get scammed'
        ].join('\n'));

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId('trade-access-role')
            .setLabel('Gain Trade Access')
            .setStyle(ButtonStyle.Success)
    );

    return channel.send({
        embeds: [embed],
        components: [row]
    });
};

const updateSticky = async (channel, key, sendSticky) => {
    if (!canUpdateSticky(key)) return;

    stickyState[key].lastUpdatedAt = Date.now();
    await deletePreviousSticky(channel, key);

    const stickyMessage = await sendSticky(channel).catch(() => null);
    if (stickyMessage) stickyState[key].lastMessageId = stickyMessage.id;
};

module.exports = new Event({
    event: 'messageCreate',
    run: async (__client__, message) => {
        if (!message.guild || message.author?.bot) return;

        if (message.channelId === config.generalChannelId) {
            await updateSticky(message.channel, 'general', sendGeneralSticky);
            return;
        }

        if (message.channelId === config.tradeAccessChannelId) {
            await updateSticky(message.channel, 'trade', sendTradeSticky);
        }
    }
}).toJSON();
