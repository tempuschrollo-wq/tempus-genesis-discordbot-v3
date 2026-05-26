const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { TICKET_BUTTON_IDS, deleteTicket } = require("../../utils/TicketSystem");

module.exports = new Component({
    customId: TICKET_BUTTON_IDS.DELETE,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        await deleteTicket(interaction);
    }
}).toJSON();
