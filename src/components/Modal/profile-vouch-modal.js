const { ModalSubmitInteraction, MessageFlags } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { addVouch } = require("../../utils/ProfileStore");
const {
    buildProfileEmbed,
    buildProfileRow,
    parseTargetId,
    VOUCH_MODAL_PREFIX
} = require("../../utils/ProfileView");

const replyEphemeral = (interaction, content) => {
    return interaction.reply({
        content,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] }
    }).catch(() => null);
};

module.exports = new Component({
    customId: VOUCH_MODAL_PREFIX,
    type: 'modal',
    /**
     *
     * @param {DiscordBot} client
     * @param {ModalSubmitInteraction} interaction
     */
    run: async (client, interaction) => {
        const targetId = parseTargetId(interaction.customId);
        if (!targetId) return;

        const reason = interaction.fields.getTextInputValue('reason')?.trim() || null;
        const targetUser = await client.users.fetch(targetId).catch(() => null);

        if (!targetUser) {
            return replyEphemeral(interaction, 'Unable to find that member.');
        }

        if (targetUser.bot) {
            return replyEphemeral(interaction, "You can't vouch for a bot.");
        }

        if (targetUser.id === interaction.user.id) {
            return replyEphemeral(interaction, "You can't vouch for yourself.");
        }

        // addVouch is a no-op when the vouch already exists (race), so we just
        // refresh the message in every case.
        addVouch(interaction.user.id, targetUser.id, reason);

        const embed = await buildProfileEmbed(client, interaction.guild, targetUser);
        const row = buildProfileRow(interaction.user.id, targetUser);

        return interaction.update({
            embeds: [embed],
            components: row ? [row] : [],
            allowedMentions: { parse: [] }
        }).catch(() => null);
    }
}).toJSON();
