const { ChannelType, ChatInputCommandInteraction, EmbedBuilder, MessageFlags, PermissionFlagsBits } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const config = require("../../config");

const DEFAULT_COLOR = '#D4AF37';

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

const getStaffRoleIds = () => {
    return [config.founderRoleId, config.moderatorRoleId]
        .filter((roleId) => typeof roleId === 'string' && roleId.trim().length)
        .map((roleId) => roleId.trim());
};

const isAuthorizedUser = async (interaction) => {
    if (interaction.user.id === config.users.ownerId) return true;
    if (config.users.developers?.includes(interaction.user.id)) return true;

    const member = interaction.member?.roles
        ? interaction.member
        : await interaction.guild?.members.fetch(interaction.user.id).catch(() => null);

    if (!member?.roles?.cache) return false;

    return getStaffRoleIds().some((roleId) => member.roles.cache.has(roleId));
};

const normalizeColor = (color) => {
    const value = color?.trim() || DEFAULT_COLOR;
    return /^#?[0-9a-f]{6}$/i.test(value) ? (value.startsWith('#') ? value : `#${value}`) : DEFAULT_COLOR;
};

const isTextTarget = (channel) => {
    if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) return false;
    return channel.type !== ChannelType.DM && channel.type !== ChannelType.GroupDM;
};

module.exports = new ApplicationCommand({
    command: {
        name: 'embed',
        description: 'Send a custom Tempus Genesis embed.',
        type: 1,
        // Staff command: hidden from normal members in the menu. Members with
        // Manage Server see it by default; other staff roles can be granted via
        // Server Settings > Integrations. Runtime guard below still enforces access.
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
        options: [
            {
                name: 'channel',
                description: 'Target channel.',
                type: 7,
                required: true
            },
            {
                name: 'title',
                description: 'Embed title.',
                type: 3,
                required: true
            },
            {
                name: 'description',
                description: 'Embed description.',
                type: 3,
                required: true
            },
            {
                name: 'color',
                description: 'Hex color. Defaults to #D4AF37.',
                type: 3,
                required: false
            },
            {
                name: 'image',
                description: 'Optional image URL.',
                type: 3,
                required: false
            },
            {
                name: 'footer',
                description: 'Optional footer text.',
                type: 3,
                required: false
            },
            {
                name: 'mention',
                description: 'Optional mention content above the embed.',
                type: 3,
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
        if (!(await isAuthorizedUser(interaction))) {
            return replyEphemeral(interaction, 'You do not have permission to use this command.');
        }

        const targetChannel = interaction.options.getChannel('channel');

        if (!isTextTarget(targetChannel)) {
            return replyEphemeral(interaction, 'Target channel is not available.');
        }

        const title = interaction.options.getString('title');
        const description = interaction.options.getString('description');
        const color = normalizeColor(interaction.options.getString('color'));
        const image = interaction.options.getString('image');
        const footer = interaction.options.getString('footer') || 'Tempus Genesis';
        const mention = interaction.options.getString('mention');

        const embed = new EmbedBuilder()
            .setColor(color)
            .setTitle(title)
            .setDescription(description)
            .setFooter({ text: footer })
            .setTimestamp();

        if (image) {
            embed.setImage(image);
        }

        const sent = await targetChannel.send({
            content: mention || undefined,
            embeds: [embed],
            allowedMentions: mention ? { parse: ['roles', 'users'] } : { parse: [] }
        }).then(() => true).catch((err) => {
            console.error('[Embed Command] Unable to send embed:', err?.message || err);
            return false;
        });

        if (!sent) {
            return replyEphemeral(interaction, 'Target channel is not available.');
        }

        return replyEphemeral(interaction, 'Embed sent successfully.');
    }
}).toJSON();
