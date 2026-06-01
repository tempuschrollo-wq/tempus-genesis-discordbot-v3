const { ChatInputCommandInteraction, PermissionFlagsBits } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");
const config = require("../../config");
const {
    buildGameRolePanel,
    buildQuestRolePanel,
    fetchTextChannel,
    interactionHasRoleSystemStaffRole,
    replyEphemeral
} = require("../../utils/RoleSystem");

module.exports = new ApplicationCommand({
    command: {
        name: 'role-panel',
        description: 'Send a Tempus Genesis role panel.',
        type: 1,
        // Staff command: hidden from normal members in the menu. Members with
        // Manage Server see it by default; other staff roles can be granted via
        // Server Settings > Integrations. Runtime guard below still enforces access.
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
        options: [
            {
                name: 'type',
                description: 'Choose which role panel to send.',
                type: 3,
                required: true,
                choices: [
                    {
                        name: 'game',
                        value: 'game'
                    },
                    {
                        name: 'quest',
                        value: 'quest'
                    }
                ]
            }
        ]
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {ChatInputCommandInteraction} interaction
     */
    run: async (client, interaction) => {
        if (!interaction.guild) {
            return replyEphemeral(interaction, 'This command can only be used inside a server.');
        }

        if (!(await interactionHasRoleSystemStaffRole(interaction))) {
            return replyEphemeral(interaction, 'Only Founder or Moderator can use this command.');
        }

        const panelType = interaction.options.getString('type');
        const channelId = panelType === 'game' ? config.selfRolesChannelId : config.engagementRolesChannelId;
        const channel = await fetchTextChannel(interaction.guild, channelId);

        if (!channel) {
            return replyEphemeral(interaction, 'Role panel channel was not found or is not a text channel.');
        }

        const payload = panelType === 'game' ? buildGameRolePanel() : buildQuestRolePanel();
        const sent = await channel.send({
            ...payload,
            allowedMentions: { parse: [] }
        }).then(() => true).catch((err) => {
            console.error('[RoleSystem] Unable to send role panel:', {
                panelType,
                channelId,
                error: err?.message || err
            });

            return false;
        });

        if (!sent) {
            return replyEphemeral(interaction, 'Unable to send role panel. Please check my permissions.');
        }

        return replyEphemeral(interaction, `Role panel sent to ${channel}.`);
    }
}).toJSON();
