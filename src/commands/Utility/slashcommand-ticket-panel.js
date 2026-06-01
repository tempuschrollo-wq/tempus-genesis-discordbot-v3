const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChatInputCommandInteraction,
    EmbedBuilder,
    PermissionFlagsBits
} = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const config = require("../../config");
const {
    getTicketCategories,
    interactionHasStaffRole,
    replyEphemeral
} = require("../../utils/TicketSystem");

const TICKET_PANEL_IMAGE_URL = 'https://media.discordapp.net/attachments/1303479444442316820/1509019088058318848/content.png?ex=6a17a70a&is=6a16558a&hm=e666a86d469296f984015b351fef3754e72a0fcfc8a227f98bab427aa93d3738&=&format=webp&quality=lossless&width=1392&height=464';

module.exports = new ApplicationCommand({
    command: {
        name: 'ticket-panel',
        description: 'Send the premium ticket panel.',
        type: 1,
        // Staff command: hidden from normal members in the menu. Members with
        // Manage Server see it by default; other staff roles can be granted via
        // Server Settings > Integrations. Runtime guard below still enforces access.
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
        options: []
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        if (!interaction.guild) {
            return replyEphemeral(interaction, 'This command can only be used inside a server.');
        }

        if (!(await interactionHasStaffRole(interaction))) {
            return replyEphemeral(interaction, 'Only Founder or Moderator can use this command.');
        }

        const panelChannelId = config.ticketPanelChannelId?.trim();

        if (!panelChannelId) {
            return replyEphemeral(interaction, 'Ticket panel channel is not configured.');
        }

        const panelChannel = interaction.guild.channels.cache.get(panelChannelId)
            || await interaction.guild.channels.fetch(panelChannelId).catch(() => null);

        if (!panelChannel || typeof panelChannel.isTextBased !== 'function' || !panelChannel.isTextBased()) {
            return replyEphemeral(interaction, 'Ticket panel channel was not found or is not a text channel.');
        }

        const categories = getTicketCategories();
        const embed = new EmbedBuilder()
            .setColor('#D4AF37')
            .setTitle('How can I help you today, Adventurer?')
            .setDescription('If you want to open a ticket, please click on the button corresponding to the type of ticket you wish to open.')
            .addFields(categories.map((category, index) => ({
                name: `${index + 1}. ${category.name}`,
                value: category.description
            })))
            .setImage(TICKET_PANEL_IMAGE_URL)
            .setTimestamp();

        const row = new ActionRowBuilder().addComponents(
            categories.map((category) => new ButtonBuilder()
                .setCustomId(category.customId)
                .setLabel(category.buttonLabel)
                .setStyle(ButtonStyle.Secondary))
        );

        const message = await panelChannel.send({
            embeds: [embed],
            components: [row]
        }).catch(() => null);

        if (!message) {
            return replyEphemeral(interaction, 'I could not send the ticket panel. Please check my permissions.');
        }

        return replyEphemeral(interaction, `Ticket panel sent to ${panelChannel}.`);
    }
}).toJSON();
