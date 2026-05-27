const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const {
    ROLE_BUTTON_IDS,
    getGameRoleByCustomId,
    toggleRole,
    replyEphemeral
} = require("../../utils/RoleSystem");

module.exports = new Component({
    customId: ROLE_BUTTON_IDS.SUNFLOWERLAND,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        const gameRole = getGameRoleByCustomId(interaction.customId);
        if (!gameRole) return replyEphemeral(interaction, 'Unable to update role. Please contact staff.');

        await toggleRole(interaction, gameRole.roleId);
    }
}).toJSON();
