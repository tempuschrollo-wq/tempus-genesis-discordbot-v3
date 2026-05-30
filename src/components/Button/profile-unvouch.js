const { ButtonInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const { removeVouch } = require("../../utils/ProfileStore");
const { buildProfileEmbed, buildProfileRow, parseTargetId, UNVOUCH_BUTTON_PREFIX } = require("../../utils/ProfileView");

module.exports = new Component({
    customId: UNVOUCH_BUTTON_PREFIX,
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        const targetId = parseTargetId(interaction.customId);
        if (!targetId) return;

        const targetUser = await client.users.fetch(targetId).catch(() => null);
        if (!targetUser) return;

        // removeVouch is a no-op when there is nothing to remove, so we just
        // refresh the message in every case.
        removeVouch(interaction.user.id, targetUser.id);

        const embed = await buildProfileEmbed(client, interaction.guild, targetUser);
        const row = buildProfileRow(interaction.user.id, targetUser);

        return interaction.update({
            embeds: [embed],
            components: row ? [row] : [],
            allowedMentions: { parse: [] }
        }).catch(() => null);
    }
}).toJSON();
