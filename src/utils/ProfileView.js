const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require("discord.js");
const { getVouches, getTier, hasVouched } = require("./ProfileStore");
const { getGameRoles } = require("./RoleSystem");

const GOLD = '#D4AF37';
const FOOTER = 'Tempus Genesis • Trust Profile';
const MAX_VOUCHERS_SHOWN = 10;

// Custom ID prefixes. The target user id is appended after a colon, e.g.
// `profile_vouch:123456789`. The components listener routes on the prefix.
const VOUCH_BUTTON_PREFIX = 'profile_vouch';
const UNVOUCH_BUTTON_PREFIX = 'profile_unvouch';
const VOUCH_MODAL_PREFIX = 'profile_vouch_modal';

const parseTargetId = (customId) => {
    const index = customId.indexOf(':');
    return index === -1 ? null : customId.slice(index + 1);
};

const formatGameRoles = (member) => {
    const owned = getGameRoles().filter((role) => role.roleId && member.roles.cache.has(role.roleId));
    if (!owned.length) return null;

    return owned.map((role) => {
        const emoji = role.emoji?.id ? `<:${role.emoji.name}:${role.emoji.id}> ` : '';
        return `${emoji}${role.label}`;
    }).join('\n');
};

/**
 * Build the gold trust-profile embed for a user. Fetches the guild member for
 * join date and game roles; degrades gracefully if the user is not in the guild.
 */
const buildProfileEmbed = async (client, guild, targetUser) => {
    const member = guild ? await guild.members.fetch(targetUser.id).catch(() => null) : null;
    const vouches = getVouches(targetUser.id);
    const count = vouches.voucherIds.length;
    const tier = getTier(count);

    const embed = new EmbedBuilder()
        .setColor(GOLD)
        .setTitle(member?.displayName || targetUser.username)
        .setThumbnail(targetUser.displayAvatarURL())
        .setFooter({ text: FOOTER })
        .setTimestamp();

    if (member?.joinedTimestamp) {
        const joinedSeconds = Math.floor(member.joinedTimestamp / 1000);
        embed.addFields({ name: 'Joined', value: `<t:${joinedSeconds}:R>`, inline: false });
    }

    if (member) {
        embed.addFields({
            name: 'Game Roles',
            value: formatGameRoles(member) || 'No game roles selected',
            inline: false
        });
    }

    embed.addFields({ name: 'Reputation', value: `${count} vouches • ${tier.name}`, inline: false });

    let vouchedBy = 'No vouches yet';
    if (count > 0) {
        const shown = vouches.voucherIds.slice(0, MAX_VOUCHERS_SHOWN);
        vouchedBy = shown.map((id) => `<@${id}>`).join(', ');
        if (count > MAX_VOUCHERS_SHOWN) {
            vouchedBy += ` and ${count - MAX_VOUCHERS_SHOWN} more`;
        }
    }
    embed.addFields({ name: 'Vouched by', value: vouchedBy, inline: false });

    return embed;
};

/**
 * Build the action row with the correct toggle button for the VIEWER's status
 * toward the target. Returns null when buttons should be hidden (self, bot,
 * or no target).
 */
const buildProfileRow = (viewerId, targetUser) => {
    if (!targetUser || targetUser.bot || viewerId === targetUser.id) return null;

    const button = new ButtonBuilder();

    if (hasVouched(viewerId, targetUser.id)) {
        button
            .setCustomId(`${UNVOUCH_BUTTON_PREFIX}:${targetUser.id}`)
            .setLabel('Unvouch')
            .setStyle(ButtonStyle.Secondary);
    } else {
        button
            .setCustomId(`${VOUCH_BUTTON_PREFIX}:${targetUser.id}`)
            .setLabel('Vouch')
            .setStyle(ButtonStyle.Primary);
    }

    return new ActionRowBuilder().addComponents(button);
};

module.exports = {
    buildProfileEmbed,
    buildProfileRow,
    parseTargetId,
    VOUCH_BUTTON_PREFIX,
    UNVOUCH_BUTTON_PREFIX,
    VOUCH_MODAL_PREFIX
};
