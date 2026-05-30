const {
    ButtonInteraction,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ActionRowBuilder
} = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { parseTargetId, VOUCH_BUTTON_PREFIX, VOUCH_MODAL_PREFIX } = require("../../utils/ProfileView");

module.exports = new Component({
    customId: VOUCH_BUTTON_PREFIX,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        const targetId = parseTargetId(interaction.customId);
        if (!targetId) return;

        const modal = new ModalBuilder()
            .setCustomId(`${VOUCH_MODAL_PREFIX}:${targetId}`)
            .setTitle('Vouch for this member');

        const reasonInput = new TextInputBuilder()
            .setCustomId('reason')
            .setLabel('Why do you trust them?')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(200)
            .setRequired(false);

        modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));

        await interaction.showModal(modal).catch(() => null);
    }
}).toJSON();
