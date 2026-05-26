const { ButtonInteraction, MessageFlags } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const Component = require("../../structure/Component");
const config = require("../../config");

const replyEphemeral = async (interaction, content) => {
    return interaction.reply({
        content,
        flags: MessageFlags.Ephemeral
    }).catch(() => null);
};

module.exports = new Component({
    customId: 'trade-access-role',
    type: 'button',
    /**
     *
     * @param {DiscordBot} client
     * @param {ButtonInteraction} interaction
     */
    run: async (client, interaction) => {
        if (!interaction.guild) {
            return replyEphemeral(interaction, 'Unable to assign role. Please contact staff.');
        }

        const roleId = config.tradeRoleId?.trim();
        const role = roleId
            ? interaction.guild.roles.cache.get(roleId) || await interaction.guild.roles.fetch(roleId).catch(() => null)
            : null;

        if (!role) {
            return replyEphemeral(interaction, 'Unable to assign role. Please contact staff.');
        }

        const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);

        if (!member) {
            return replyEphemeral(interaction, 'Unable to assign role. Please contact staff.');
        }

        if (member.roles.cache.has(role.id)) {
            return replyEphemeral(interaction, 'You already have trade access.');
        }

        const assigned = await member.roles.add(role).then(() => true).catch(() => false);

        if (!assigned) {
            return replyEphemeral(interaction, 'Unable to assign role. Please contact staff.');
        }

        return replyEphemeral(interaction, 'Trade access granted.');
    }
}).toJSON();
