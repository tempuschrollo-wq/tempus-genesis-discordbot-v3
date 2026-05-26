const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { TICKET_BUTTON_IDS, transcriptTicket } = require("../../utils/TicketSystem");

module.exports = new Component({
    customId: TICKET_BUTTON_IDS.TRANSCRIPT,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        await transcriptTicket(interaction);
    }
}).toJSON();
