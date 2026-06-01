const { ChatInputCommandInteraction } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const ApplicationCommand = require("../../structure/ApplicationCommand");

module.exports = new ApplicationCommand({
    command: {
        name: 'help',
        description: 'Replies with a list of available application commands.',
        type: 1,
        options: []
    },
    options: {
        cooldown: 10000
    },
    /**
     * 
     * @param {DiscordBot} client 
     * @param {ChatInputCommandInteraction} interaction 
     */
    run: async (client, interaction) => {
        // Only list public slash commands: chat input (type 1) with no
        // default_member_permissions restriction. This hides developer commands
        // (eval, reload), staff commands (embed, role-panel, ticket-panel), and
        // any context menu entries from normal members.
        const publicCommands = client.collection.application_commands
            .filter((cmd) => cmd.command?.type === 1 && !cmd.command?.default_member_permissions)
            .map((cmd) => '`/' + cmd.command.name + '`');

        await interaction.reply({
            content: publicCommands.length
                ? publicCommands.join(', ')
                : 'No public commands are available right now.',
            allowedMentions: { parse: [] }
        });
    }
}).toJSON();