const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { TICKET_CATEGORIES, createTicket } = require("../../utils/TicketSystem");

module.exports = new Component({
    customId: 'official_report',
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        // Reuse the existing General Support ticket flow. createTicket handles
        // the active-ticket guard, channel naming, staff mentions, permissions,
        // and the ephemeral acknowledgement, so behavior is identical to the
        // ticket panel's Support button.
        await createTicket(interaction, TICKET_CATEGORIES.support);
    }
}).toJSON();
