const {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChatInputCommandInteraction,
    EmbedBuilder
} = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const config = require("../../config");
const {
    getTicketCategories,
    interactionHasStaffRole,
    replyEphemeral
} = require("../../utils/TicketSystem");

module.exports = new ApplicationCommand({
    command: {
        name: 'ticket-panel',
        description: 'Send the premium ticket panel.',
        type: 1,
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
            .setColor('#7C3AED')
            .setTitle('How can I help you today, Adventurer?')
            .setDescription('If you want to open a ticket, please click on the button corresponding to the type of ticket you wish to open.')
            .addFields(categories.map((category, index) => ({
                name: `${index + 1}. ${category.name}`,
                value: category.description
            })))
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
