const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { TICKET_CATEGORIES, createTicket } = require("../../utils/TicketSystem");

module.exports = new Component({
    customId: TICKET_CATEGORIES.contentCreator.customId,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        await createTicket(interaction, TICKET_CATEGORIES.contentCreator);
    }
}).toJSON();
