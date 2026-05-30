const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    MessageFlags
} = require("discord.js");
const config = require("../config");

const ROLE_BUTTON_IDS = {
    RAVENQUEST: 'role-game-ravenquest',
    BIGTIME: 'role-game-bigtime',
    MAPLESTORY: 'role-game-maplestory',
    SUNFLOWERLAND: 'role-game-sunflowerland',
    TRIUMPH: 'role-game-triumph',
    QUEST: 'role-engagement-quest'
};
const GAME_ROLE_PANEL_IMAGE_URL = 'https://cdn.discordapp.com/attachments/1303479444442316820/1509018455951540323/content.png?ex=6a17a674&is=6a1654f4&hm=b1297c206588a5a677d824f2b88b934e40451b43271d61654f832a7ad0736c3a&';
const QUEST_ROLE_PANEL_IMAGE_URL = 'https://media.discordapp.net/attachments/1303479444442316820/1509020028744241282/content.png?ex=6a17a7eb&is=6a16566b&hm=28b984f91003a2e71dc6810eea4c035c4e4f011dd6e221246dd46dfb978d5c09&=&format=webp&quality=lossless&width=1392&height=464';

const GAME_ROLE_BUTTONS = [
    {
        customId: ROLE_BUTTON_IDS.RAVENQUEST,
        label: 'RavenQuest',
        emoji: { name: 'raven2', id: '1285102129526345748' },
        roleConfigKey: 'ravenQuestRoleId'
    },
    {
        customId: ROLE_BUTTON_IDS.BIGTIME,
        label: 'BigTime',
        emoji: { name: 'bigtime', id: '1284186971689975899' },
        roleConfigKey: 'bigTimeRoleId'
    },
    {
        customId: ROLE_BUTTON_IDS.MAPLESTORY,
        label: 'MapleStory',
        emoji: { name: 'msu', id: '1389988508449509477' },
        roleConfigKey: 'mapleStoryRoleId'
    },
    {
        customId: ROLE_BUTTON_IDS.SUNFLOWERLAND,
        label: 'Sunflower Land',
        emoji: { name: 'sunflowerland', id: '1346677938824941578' },
        roleConfigKey: 'sunflowerLandRoleId'
    },
    {
        customId: ROLE_BUTTON_IDS.TRIUMPH,
        label: 'Triumph Games',
        emoji: { name: 'triumph', id: '1420439524768481300' },
        roleConfigKey: 'triumphRoleId'
    }
];

const getStaffRoleIds = () => {
    return [config.founderRoleId, config.moderatorRoleId]
        .filter((roleId) => typeof roleId === 'string' && roleId.trim().length)
        .map((roleId) => roleId.trim());
};

const getInteractionMember = async (interaction) => {
    if (interaction.member?.roles) return interaction.member;
    return interaction.guild?.members.fetch(interaction.user.id).catch(() => null);
};

const interactionHasRoleSystemStaffRole = async (interaction) => {
    const member = await getInteractionMember(interaction);
    const staffRoleIds = getStaffRoleIds();

    if (!member?.roles || !staffRoleIds.length) return false;

    return staffRoleIds.some((roleId) => member.roles.cache.has(roleId));
};

const replyEphemeral = async (interaction, content) => {
    const payload = {
        content,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] }
    };

    if (interaction.deferred || interaction.replied) {
        return interaction.followUp(payload).catch(() => null);
    }

    return interaction.reply(payload).catch(() => null);
};

const fetchTextChannel = async (guild, channelId) => {
    if (!guild || !channelId) return null;

    const channel = guild.channels.cache.get(channelId)
        || await guild.channels.fetch(channelId).catch(() => null);

    if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) {
        return null;
    }

    return channel;
};

const getRole = async (guild, roleId) => {
    if (!guild || !roleId) return null;
    return guild.roles.cache.get(roleId) || await guild.roles.fetch(roleId).catch(() => null);
};

const toggleRole = async (interaction, roleId, messages = {}) => {
    if (!interaction.guild) {
        return replyEphemeral(interaction, 'Unable to update role. Please contact staff.');
    }

    const role = await getRole(interaction.guild, roleId);
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);

    if (!role || !member) {
        return replyEphemeral(interaction, 'Unable to update role. Please contact staff.');
    }

    try {
        if (member.roles.cache.has(role.id)) {
            await member.roles.remove(role);
            return replyEphemeral(interaction, messages.removed || `Removed ${role.name}.`);
        }

        await member.roles.add(role);
        return replyEphemeral(interaction, messages.added || `Added ${role.name}.`);
    } catch (err) {
        console.error('[RoleSystem] Unable to update role:', {
            userId: interaction.user.id,
            roleId: role.id,
            error: err?.message || err
        });

        return replyEphemeral(interaction, 'Unable to update role. Please contact staff.');
    }
};

const assignJoinRoles = async (member) => {
    const joinRoleIds = [config.memberRoleId, config.questRoleId]
        .filter((roleId) => typeof roleId === 'string' && roleId.trim().length);

    for (const roleId of joinRoleIds) {
        try {
            const role = await getRole(member.guild, roleId);

            if (!role) {
                console.error('[RoleSystem] Autorole missing:', roleId);
                continue;
            }

            await member.roles.add(role);
        } catch (err) {
            console.error('[RoleSystem] Autorole failed:', {
                userId: member.id,
                roleId,
                error: err?.message || err
            });
        }
    }
};

const buildGameRolePanel = () => {
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('🎮 Pick Your Game Roles')
        .setDescription([
            'Choose the games you play so the community can find you easily.',
            '',
            '🖥️ PC Games',
            `<:raven2:1285102129526345748> <@&${config.ravenQuestRoleId}>`,
            `<:bigtime:1284186971689975899> <@&${config.bigTimeRoleId}>`,
            `<:msu:1389988508449509477> <@&${config.mapleStoryRoleId}>`,
            '',
            '🖥️📱 Cross Platform Games',
            `<:sunflowerland:1346677938824941578> <@&${config.sunflowerLandRoleId}>`,
            `<:triumph:1420439524768481300> <@&${config.triumphRoleId}>`
        ].join('\n'))
        .setImage(GAME_ROLE_PANEL_IMAGE_URL)
        .setFooter({ text: 'Tempus Genesis • Role System' });

    const row = new ActionRowBuilder().addComponents(
        GAME_ROLE_BUTTONS.map((button) => new ButtonBuilder()
            .setCustomId(button.customId)
            .setEmoji(button.emoji)
            .setStyle(ButtonStyle.Secondary))
    );

    return {
        embeds: [embed],
        components: [row]
    };
};

const buildQuestRolePanel = () => {
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('✨ Tempus Genesis Social Point')
        .setDescription([
            'Introduction to our Engage Quest System',
            '',
            "Hey Tempus family! We're looking to introduce a system to reward active players of our community that participate in the quests that we have.",
            '',
            'How to earn points?',
            '',
            '• Get the quest role from this panel.',
            '• Whenever a quest is shared in #social-media, repost, like, and comment to gain points for each action.',
            '• Watch Tempus Genesis Affiliate Streamers on Twitch when shared inside #streaming.',
            '',
            'With the points you can:',
            '',
            '• Buy entries to giveaways.',
            '• Win WLs in different projects directly without raffle.',
            '• Participate in tournaments organized by Tempus Genesis.',
            '',
            'Click the button below to toggle your Quest role.'
        ].join('\n'))
        .setImage(QUEST_ROLE_PANEL_IMAGE_URL)
        .setFooter({ text: 'Tempus Genesis • Engagement System' });

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(ROLE_BUTTON_IDS.QUEST)
            .setEmoji({ name: 'GG', id: '1298965765818683392' })
            .setStyle(ButtonStyle.Success)
    );

    return {
        embeds: [embed],
        components: [row]
    };
};

const getGameRoleByCustomId = (customId) => {
    const button = GAME_ROLE_BUTTONS.find((entry) => entry.customId === customId);
    if (!button) return null;

    return {
        ...button,
        roleId: config[button.roleConfigKey]
    };
};

// Exported so other modules (e.g. /profile) can filter a member's roles down
// to just the TG game roles. Resolves each role id from config at call time.
const getGameRoles = () => {
    return GAME_ROLE_BUTTONS.map((button) => ({
        key: button.customId,
        label: button.label,
        roleId: config[button.roleConfigKey],
        emoji: button.emoji
    }));
};

module.exports = {
    ROLE_BUTTON_IDS,
    buildGameRolePanel,
    buildQuestRolePanel,
    fetchTextChannel,
    interactionHasRoleSystemStaffRole,
    replyEphemeral,
    toggleRole,
    assignJoinRoles,
    getGameRoleByCustomId,
    getGameRoles
};
