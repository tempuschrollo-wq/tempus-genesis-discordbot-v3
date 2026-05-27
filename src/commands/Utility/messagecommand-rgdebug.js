const { Message } = require("discord.js");
const DiscordBot = require("../../client/DiscordBot");
const MessageCommand = require("../../structure/MessageCommand");
const config = require("../../config");
const { debugRavenGuardianEndpoints } = require("../../services/ravenGuardian");

const TEMP_DEBUG_USER_IDS = ['428912041143697408'];

const isDebugAllowed = (userId) => {
    return userId === config.users.ownerId
        || config.users.developers?.includes(userId)
        || TEMP_DEBUG_USER_IDS.includes(userId);
};

const formatPreview = (value, maxLength = 300) => {
    if (!value) return '(empty)';
    return String(value).replace(/`/g, "'").slice(0, maxLength);
};

const formatKeys = (keys) => {
    if (!Array.isArray(keys) || !keys.length) return '(none)';
    return keys.slice(0, 20).join(', ');
};

const formatFrontendDecode = (value) => {
    if (value === 'messagepack') return 'messagepack';
    if (value === true) return 'yes';
    if (value === 'not implemented') return 'not implemented';
    return 'no';
};

const formatResult = (result) => {
    if (!result.ok) {
        return [
            `Endpoint: ${result.endpoint}`,
            'Status: failed',
            `Error: ${formatPreview(result.error, 500)}`
        ].join('\n');
    }

    return [
        `Endpoint: ${result.endpoint}`,
        `Content-Type: ${result.contentType || '(none)'}`,
        `Encrypted bytes: ${result.encryptedByteLength}`,
        `Decrypted bytes: ${result.decryptedByteLength}`,
        `JSON parse succeeded: ${result.jsonParseSucceeded ? 'yes' : 'no'}`,
        `MessagePack decode succeeded: ${result.messagePackDecodeSucceeded ? 'yes' : 'no'}`,
        `Frontend decode succeeded: ${formatFrontendDecode(result.frontendDecodeSucceeded)}`,
        `Decode method: ${result.decodeMethod || '(none)'}`,
        `Final object keys: ${formatKeys(result.finalObjectKeys)}`,
        ...(result.finalArrayLength !== null ? [
            `Array length: ${result.finalArrayLength}`,
            `First array item keys: ${formatKeys(result.firstArrayItemKeys)}`
        ] : []),
        `First 100 decrypted bytes: ${formatPreview(result.first100DecryptedBytesPreview, 350)}`,
        `TextDecoder preview: ${formatPreview(result.textDecoderPreview)}`
    ].join('\n');
};

const chunkMessages = (sections) => {
    const chunks = [];
    let current = 'RavenGuardian debug summary\n\n';

    for (const section of sections) {
        const next = `${current}\`\`\`text\n${section}\n\`\`\`\n`;

        if (next.length > 1900) {
            chunks.push(current.trim());
            current = `\`\`\`text\n${section}\n\`\`\`\n`;
        } else {
            current = next;
        }
    }

    if (current.trim()) chunks.push(current.trim());

    return chunks;
};

module.exports = new MessageCommand({
    command: {
        name: 'rgdebug',
        description: 'Debug RavenGuardian fetch/decrypt/decode pipeline.',
        permissions: ['SendMessages']
    },
    /**
     *
     * @param {DiscordBot} client
     * @param {Message} message
     * @param {string[]} args
     */
    run: async (client, message, args) => {
        if (!isDebugAllowed(message.author.id)) {
            console.log('[RavenGuardian Debug] Permission denied for user ID:', message.author.id);

            await message.reply({
                content: 'You do not have permission to use this debug command.',
                allowedMentions: { parse: [] }
            });
            return;
        }

        await message.reply({
            content: 'Running RavenGuardian debug pipeline...',
            allowedMentions: { parse: [] }
        });

        const results = await debugRavenGuardianEndpoints();
        const sections = results.map((result) => {
            console.log('[RavenGuardian Debug]', formatResult(result));
            return formatResult(result);
        });
        const chunks = chunkMessages(sections);

        for (const chunk of chunks) {
            await message.channel.send({
                content: chunk,
                allowedMentions: { parse: [] }
            }).catch(() => null);
        }
    }
}).toJSON();
