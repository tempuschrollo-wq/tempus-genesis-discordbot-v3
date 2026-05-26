const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelType,
    EmbedBuilder,
    MessageFlags,
    PermissionFlagsBits
} = require("discord.js");
const config = require("../config");

const TICKET_BUTTON_IDS = {
    CONTENT_CREATOR: 'ticket-open-content-creator',
    PARTNERSHIPS: 'ticket-open-partnerships',
    SUPPORT: 'ticket-open-support',
    CLAIM: 'ticket-claim',
    CLOSE: 'ticket-close',
    TRANSCRIPT: 'ticket-transcript',
    OPEN: 'ticket-open',
    DELETE: 'ticket-delete'
};

const TICKET_CATEGORIES = {
    contentCreator: {
        key: 'content-creator',
        name: 'Content Creator Program',
        buttonLabel: '🧙 Content Creator Program',
        customId: TICKET_BUTTON_IDS.CONTENT_CREATOR,
        description: 'Contact our team to learn more about the Creator Program and receive guidance on the application process. This channel is dedicated to assisting creators on how to join our official network and addressing any inquiries regarding the program\'s requirements and status.'
    },
    partnerships: {
        key: 'partnerships',
        name: 'Community Collaborations & Partnerships',
        buttonLabel: '🧙 Collaboration & Partnerships',
        customId: TICKET_BUTTON_IDS.PARTNERSHIPS,
        description: 'This category is reserved for professional networking, formal business inquiries, and new collaboration proposals. Use this option to discuss potential partnership opportunities or to coordinate the fulfillment of rewards associated with established collaborations or corporate events.'
    },
    support: {
        key: 'general-support',
        name: 'General Support',
        buttonLabel: '🧙 General Support',
        customId: TICKET_BUTTON_IDS.SUPPORT,
        description: 'Access our dedicated Support Team for assistance with technical troubleshooting, general inquiries or account-related issues. This channel is also the official gateway for reporting violations of our community standards and ensuring a secure environment for all users.'
    }
};

const TICKET_PERMISSIONS = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.ReadMessageHistory
];

const getTicketCategories = () => Object.values(TICKET_CATEGORIES);

const getStaffRoleIds = () => {
    return [...new Set([config.founderRoleId, config.moderatorRoleId]
        .filter((roleId) => typeof roleId === 'string' && roleId.trim().length)
        .map((roleId) => roleId.trim()))];
};

const hasStaffRole = (member) => {
    const roleIds = getStaffRoleIds();
    const roles = member?.roles;

    if (!roles || !roleIds.length) return false;
    if (roles.cache) return roleIds.some((roleId) => roles.cache.has(roleId));
    if (Array.isArray(roles)) return roleIds.some((roleId) => roles.includes(roleId));

    return false;
};

const getInteractionMember = async (interaction) => {
    if (interaction.member?.roles) return interaction.member;
    return interaction.guild?.members.fetch(interaction.user.id).catch(() => null);
};

const interactionHasStaffRole = async (interaction) => {
    return hasStaffRole(await getInteractionMember(interaction));
};

const replyEphemeral = async (interaction, content) => {
    const payload = {
        content,
        flags: MessageFlags.Ephemeral
    };

    if (interaction.deferred || interaction.replied) {
        return interaction.followUp(payload).catch(() => null);
    }

    return interaction.reply(payload).catch(() => null);
};

const sanitizeChannelPart = (value) => {
    return value
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'user';
};

const getTicketChannelName = (user, prefix = 'ticket') => {
    return `${prefix}-${sanitizeChannelPart(user.username || user.displayName || user.id)}`.slice(0, 100);
};

const buildTicketTopic = (ownerId, categoryKey, claimedById = null) => {
    return [
        `ticket-owner:${ownerId}`,
        `ticket-category:${categoryKey}`,
        claimedById ? `ticket-claimed:${claimedById}` : null
    ].filter(Boolean).join(';');
};

const getTicketOwnerId = (channel) => {
    return channel?.topic?.match(/ticket-owner:(\d+)/)?.[1] || null;
};

const getTicketCategoryKey = (channel) => {
    return channel?.topic?.match(/ticket-category:([^;]+)/)?.[1] || 'ticket';
};

const getTicketClaimedById = (channel) => {
    return channel?.topic?.match(/ticket-claimed:(\d+)/)?.[1] || null;
};

const findActiveTicket = async (guild, userId) => {
    await guild.channels.fetch().catch(() => null);

    return guild.channels.cache.find((channel) => {
        return channel.type === ChannelType.GuildText && getTicketOwnerId(channel) === userId;
    });
};

const getExistingStaffRoleIds = async (guild) => {
    const existingRoleIds = [];

    for (const roleId of getStaffRoleIds()) {
        const role = guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
        if (role) existingRoleIds.push(roleId);
    }

    return existingRoleIds;
};

const buildPermissionOverwrites = async (interaction) => {
    const staffRoleIds = await getExistingStaffRoleIds(interaction.guild);
    const overwrites = [
        {
            id: interaction.guild.roles.everyone.id,
            deny: [PermissionFlagsBits.ViewChannel]
        },
        {
            id: interaction.user.id,
            allow: TICKET_PERMISSIONS
        },
        {
            id: interaction.client.user.id,
            allow: [...TICKET_PERMISSIONS, PermissionFlagsBits.ManageChannels]
        }
    ];

    for (const roleId of staffRoleIds) {
        overwrites.push({
            id: roleId,
            allow: TICKET_PERMISSIONS
        });
    }

    return overwrites;
};

const buildStaffMentions = () => {
    const mentions = getStaffRoleIds().map((roleId) => `<@&${roleId}>`);
    return mentions.length ? mentions.join(' ') : 'Staff Team';
};

const buildTicketControls = () => {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(TICKET_BUTTON_IDS.CLAIM)
            .setLabel('Claim Ticket')
            .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
            .setCustomId(TICKET_BUTTON_IDS.CLOSE)
            .setLabel('Close Ticket')
            .setStyle(ButtonStyle.Danger)
    );
};

const buildPostCloseControls = () => {
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(TICKET_BUTTON_IDS.TRANSCRIPT)
            .setLabel('📄 Transcript')
            .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
            .setCustomId(TICKET_BUTTON_IDS.OPEN)
            .setLabel('🔓 Open')
            .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
            .setCustomId(TICKET_BUTTON_IDS.DELETE)
            .setLabel('⛔ Delete')
            .setStyle(ButtonStyle.Danger)
    );
};

const buildPostCloseEmbed = () => {
    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('Support team ticket controls')
        .setTimestamp();
};

const buildTicketEmbed = (category, user) => {
    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle(`${category.name} Ticket`)
        .setDescription('Thank you for reaching out. A staff member will assist you soon.')
        .addFields(
            { name: 'Ticket Category', value: category.name, inline: false },
            { name: 'Opened By', value: `<@${user.id}>`, inline: true },
            { name: 'Staff', value: buildStaffMentions(), inline: true },
            { name: 'Instruction', value: 'Please describe your request clearly while our team prepares to help you.', inline: false }
        )
        .setTimestamp();
};

const createTicket = async (interaction, category) => {
    if (!interaction.guild) {
        return replyEphemeral(interaction, 'Tickets can only be opened inside a server.');
    }

    const activeTicket = await findActiveTicket(interaction.guild, interaction.user.id);

    if (activeTicket) {
        return replyEphemeral(interaction, `You already have an active ticket: ${activeTicket}`);
    }

    const permissionOverwrites = await buildPermissionOverwrites(interaction);
    let channel = null;

    try {
        channel = await interaction.guild.channels.create({
            name: getTicketChannelName(interaction.user),
            type: ChannelType.GuildText,
            topic: buildTicketTopic(interaction.user.id, category.key),
            permissionOverwrites,
            reason: `Ticket opened by ${interaction.user.tag}`
        });
    } catch {
        return replyEphemeral(interaction, 'I could not create your ticket channel. Please ask staff to check my permissions.');
    }

    await channel.send({
        content: `<@${interaction.user.id}>`,
        embeds: [buildTicketEmbed(category, interaction.user)],
        components: [buildTicketControls()],
        allowedMentions: {
            users: [interaction.user.id],
            roles: getStaffRoleIds()
        }
    }).catch(() => null);

    return replyEphemeral(interaction, `Ticket created: ${channel}`);
};

const canUseStaffTicketAction = async (interaction, ownerId) => {
    return interaction.user.id !== ownerId && await interactionHasStaffRole(interaction);
};

const lockTicketOpener = async (channel, ownerId) => {
    await channel.permissionOverwrites.edit(ownerId, {
        ViewChannel: true,
        SendMessages: false,
        ReadMessageHistory: true
    });
};

const unlockTicketOpener = async (channel, ownerId) => {
    await channel.permissionOverwrites.edit(ownerId, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true
    });
};

const claimTicket = async (interaction) => {
    const ownerId = getTicketOwnerId(interaction.channel);

    if (!ownerId) {
        return replyEphemeral(interaction, 'This action can only be used inside a ticket channel.');
    }

    if (!(await canUseStaffTicketAction(interaction, ownerId))) {
        return replyEphemeral(interaction, 'Only staff can use this action.');
    }

    const claimedById = getTicketClaimedById(interaction.channel);

    if (claimedById) {
        return replyEphemeral(interaction, `Ticket already claimed by <@${claimedById}>.`);
    }

    try {
        await interaction.channel.setTopic(buildTicketTopic(ownerId, getTicketCategoryKey(interaction.channel), interaction.user.id));
    } catch {
        return replyEphemeral(interaction, 'I could not claim this ticket. Please ask staff to check my channel permissions.');
    }

    const claimedName = interaction.channel.name.startsWith('ticket-')
        ? interaction.channel.name.replace(/^ticket-/, 'claimed-')
        : `claimed-${sanitizeChannelPart(interaction.channel.name)}`;

    await interaction.channel.setName(claimedName.slice(0, 100)).catch(() => null);

    return interaction.reply({
        content: `Ticket claimed by <@${interaction.user.id}>`
    }).catch(() => null);
};

const closeTicket = async (interaction) => {
    const ownerId = getTicketOwnerId(interaction.channel);

    if (!ownerId) {
        return replyEphemeral(interaction, 'This action can only be used inside a ticket channel.');
    }

    if (!(await canUseStaffTicketAction(interaction, ownerId))) {
        return replyEphemeral(interaction, 'Only staff can use this action.');
    }

    try {
        await lockTicketOpener(interaction.channel, ownerId);
    } catch {
        return replyEphemeral(interaction, 'I could not lock this ticket. Please ask staff to check my channel permissions.');
    }

    return interaction.reply({
        embeds: [buildPostCloseEmbed()],
        components: [buildPostCloseControls()]
    }).catch(() => null);
};

const transcriptTicket = async (interaction) => {
    const ownerId = getTicketOwnerId(interaction.channel);

    if (!ownerId) {
        return replyEphemeral(interaction, 'This action can only be used inside a ticket channel.');
    }

    if (!(await canUseStaffTicketAction(interaction, ownerId))) {
        return replyEphemeral(interaction, 'Only staff can use this action.');
    }

    return replyEphemeral(interaction, 'Transcript feature coming soon.');
};

const openTicket = async (interaction) => {
    const ownerId = getTicketOwnerId(interaction.channel);

    if (!ownerId) {
        return replyEphemeral(interaction, 'This action can only be used inside a ticket channel.');
    }

    if (!(await canUseStaffTicketAction(interaction, ownerId))) {
        return replyEphemeral(interaction, 'Only staff can use this action.');
    }

    try {
        await unlockTicketOpener(interaction.channel, ownerId);
    } catch {
        return replyEphemeral(interaction, 'I could not reopen this ticket. Please ask staff to check my channel permissions.');
    }

    return interaction.reply({
        content: `Ticket reopened by <@${interaction.user.id}>`
    }).catch(() => null);
};

const deleteTicket = async (interaction) => {
    const ownerId = getTicketOwnerId(interaction.channel);

    if (!ownerId) {
        return replyEphemeral(interaction, 'This action can only be used inside a ticket channel.');
    }

    if (!(await canUseStaffTicketAction(interaction, ownerId))) {
        return replyEphemeral(interaction, 'Only staff can use this action.');
    }

    await interaction.reply({
        content: 'Ticket will be deleted in 5 seconds.'
    }).catch(() => null);

    setTimeout(() => {
        interaction.channel?.delete(`Ticket deleted by ${interaction.user.tag}`).catch(() => null);
    }, 5000);
};

module.exports = {
    TICKET_BUTTON_IDS,
    TICKET_CATEGORIES,
    getTicketCategories,
    interactionHasStaffRole,
    createTicket,
    claimTicket,
    closeTicket,
    transcriptTicket,
    openTicket,
    deleteTicket,
    replyEphemeral
};
