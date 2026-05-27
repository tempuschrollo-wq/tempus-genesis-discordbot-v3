const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const config = require("../../config");
const {
    ROLE_BUTTON_IDS,
    toggleRole
} = require("../../utils/RoleSystem");

module.exports = new Component({
    customId: ROLE_BUTTON_IDS.QUEST,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        await toggleRole(interaction, config.questRoleId, {
            added: 'Added Quest role.',
            removed: 'Removed Quest role.'
        });
    }
}).toJSON();
