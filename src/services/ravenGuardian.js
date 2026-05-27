const { createHash, webcrypto } = require("crypto");
const { TextDecoder } = require("util");
const { EmbedBuilder } = require("discord.js");
const { decode } = require("@msgpack/msgpack");
const cron = require("node-cron");

// PHASE 1: fetch + AES decrypt debug.
// PHASE 2: port RavenGuardian frontend decode from index-Bn_FT6IN.js if needed.
// PHASE 3: map decoded objects into Discord embed.
// PHASE 4: enable cron scheduler only after debug works.

const RAVEN_GUARDIAN_BASE_URL = 'https://api.ravenguardian.com';
const ENDPOINTS = {
    bossBounty: 'bossbounty',
    expedition: 'expedition',
    tyrant: 'tyrant/active',
    tokenPriceHistory: 'token-price-history'
};
const RAVEN_GUARDIAN_ENDPOINTS = Object.values(ENDPOINTS);
const REQUEST_TIMEOUT_MS = 15000;
const TEXT_DECODER = new TextDecoder();
const RAVEN_GUARDIAN_SCHEDULE = '0 8,20 * * *';
const RAVEN_GUARDIAN_TIMEZONE = 'Asia/Jakarta';
const RAVEN_GUARDIAN_IMAGE_URL = 'https://media.discordapp.net/attachments/1303479444442316820/1508993810653515936/98bdd4d2-40db-48f5-acfd-71373f6f36b0.png?ex=6a178f80&is=6a163e00&hm=1800c3af5e20fa54dfbefd50f6d33a0a22aef2001fbc955b20d6ad39f831c1b2&=&format=webp&quality=lossless&width=1392&height=464';
let ravenGuardianSchedulerStarted = false;
let ravenGuardianSchedulerTask = null;

const FEED_THE_MUNK_PROFESSIONS = [
    'Alchemy',
    'Blacksmithing',
    'Carpentry',
    'Weaving',
    'Cooking'
];
const FEED_THE_MUNK_BASE = new Date('2025-09-23T12:00:00Z');

const MONOLITH_SCHEDULE = [
    { day: 1, startHour: 18, startMinute: 0, endHour: 21, endMinute: 0 },
    { day: 1, startHour: 6, startMinute: 0, endHour: 9, endMinute: 0 },
    { day: 2, startHour: 12, startMinute: 0, endHour: 15, endMinute: 0 },
    { day: 2, startHour: 0, startMinute: 0, endHour: 3, endMinute: 0 },
    { day: 3, startHour: 15, startMinute: 0, endHour: 18, endMinute: 0 },
    { day: 3, startHour: 3, startMinute: 0, endHour: 6, endMinute: 0 },
    { day: 4, startHour: 18, startMinute: 0, endHour: 21, endMinute: 0 },
    { day: 4, startHour: 6, startMinute: 0, endHour: 9, endMinute: 0 },
    { day: 5, startHour: 21, startMinute: 0, endHour: 24, endMinute: 0 },
    { day: 5, startHour: 9, startMinute: 0, endHour: 12, endMinute: 0 },
    { day: 6, startHour: 12, startMinute: 0, endHour: 15, endMinute: 0 },
    { day: 6, startHour: 0, startMinute: 0, endHour: 3, endMinute: 0 },
    { day: 0, startHour: 15, startMinute: 0, endHour: 18, endMinute: 0 },
    { day: 0, startHour: 3, startMinute: 0, endHour: 6, endMinute: 0 }
];

const normalizeEndpointPath = (path) => {
    return String(path || '')
        .replace(/^\/+/, '')
        .replace(/^api\/+/i, '');
};

const previewText = (text, maxLength = 300) => {
    return String(text || '')
        .replace(/\u0000/g, '\\0')
        .slice(0, maxLength);
};

const previewBytes = (bytes, maxLength = 100) => {
    return Array.from(Buffer.from(bytes).subarray(0, maxLength))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(' ');
};

const getObjectKeys = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return Object.keys(value);
};

const getArrayLength = (value) => {
    return Array.isArray(value) ? value.length : null;
};

const getFirstArrayItemKeys = (value) => {
    if (!Array.isArray(value) || !value.length) return [];
    return getObjectKeys(value[0]);
};

const getUsefulResponseHeaders = (headers) => {
    const usefulHeaders = {};
    const exactHeaderNames = new Set([
        'content-type',
        'server',
        'date',
        'cf-ray',
        'cf-cache-status',
        'content-length',
        'cache-control',
        'vary',
        'via'
    ]);

    for (const [name, value] of headers.entries()) {
        const lowerName = name.toLowerCase();

        if (exactHeaderNames.has(lowerName) || lowerName.startsWith('cf-') || lowerName.includes('cloudflare')) {
            usefulHeaders[lowerName] = value;
        }
    }

    return usefulHeaders;
};

const formatError = (err) => {
    if (err?.name === 'AbortError') return 'Request timed out after 15 seconds.';
    return err?.message || String(err);
};

const envFlag = (name) => {
    return String(process.env[name] || '').trim().toLowerCase() === 'true';
};

function getFeedTheMunk(now = new Date()) {
    const current = new Date(now);

    if (current.getUTCHours() < 12) {
        current.setUTCDate(current.getUTCDate() - 1);
    }

    current.setUTCHours(12, 0, 0, 0);

    const diffMs = Math.abs(current.getTime() - FEED_THE_MUNK_BASE.getTime());
    const dayIndex = Math.floor(diffMs / 86_400_000) % FEED_THE_MUNK_PROFESSIONS.length;

    return {
        profession: FEED_THE_MUNK_PROFESSIONS[dayIndex],
        index: dayIndex,
        anchorTimeUtc: current.toISOString()
    };
}

function nextUtcDayTime(now, targetDay, hour, minute, weekOffset = 0) {
    const d = new Date(now);
    d.setUTCSeconds(0, 0);

    const currentDay = d.getUTCDay();
    let daysAhead = targetDay - currentDay;
    if (daysAhead < 0) daysAhead += 7;

    d.setUTCDate(d.getUTCDate() + daysAhead + weekOffset * 7);
    d.setUTCHours(hour, minute, 0, 0);

    if (d <= now) {
        d.setUTCDate(d.getUTCDate() + 7);
    }

    return d;
}

const utcDayTimeForWeek = (now, targetDay, hour, minute, weekOffset = 0) => {
    const d = new Date(now);
    d.setUTCSeconds(0, 0);

    const currentDay = d.getUTCDay();
    const daysFromCurrentWeek = targetDay - currentDay;

    d.setUTCDate(d.getUTCDate() + daysFromCurrentWeek + weekOffset * 7);
    d.setUTCHours(hour, minute, 0, 0);

    return d;
};

function getMonolithTimes(now = new Date()) {
    const candidates = [];

    for (let weekOffset = -1; weekOffset < 2; weekOffset++) {
        for (const slot of MONOLITH_SCHEDULE) {
            const start = utcDayTimeForWeek(now, slot.day, slot.startHour, slot.startMinute, weekOffset);
            const end = new Date(start);

            if (slot.endHour === 24) {
                end.setUTCHours(0, slot.endMinute, 0, 0);
                end.setUTCDate(end.getUTCDate() + 1);
            } else {
                end.setUTCHours(slot.endHour, slot.endMinute, 0, 0);
            }

            candidates.push({ start, end });
        }
    }

    candidates.sort((a, b) => a.start - b.start);

    const active = candidates.find((slot) => now >= slot.start && now < slot.end);
    const upcoming = candidates.filter((slot) => slot.start > now);

    return {
        active: active ?? null,
        next: active ? upcoming[0] ?? null : upcoming[0] ?? null,
        afterNext: active ? upcoming[1] ?? null : upcoming[1] ?? null
    };
}

const importRavenGuardianKey = async () => {
    const secret = process.env.RAVENGUARDIAN_SECRET;

    if (!secret) {
        throw new Error('RAVENGUARDIAN_SECRET is not configured.');
    }

    const keyBytes = createHash('sha256').update(secret, 'utf8').digest();

    return webcrypto.subtle.importKey(
        'raw',
        keyBytes,
        { name: 'AES-GCM' },
        false,
        ['decrypt']
    );
};

const decryptRavenGuardian = async (buffer) => {
    const encryptedBytes = Buffer.from(buffer);

    if (encryptedBytes.length <= 12) {
        throw new Error('Encrypted response is too short to contain an AES-GCM IV and payload.');
    }

    const iv = encryptedBytes.subarray(0, 12);
    const ciphertext = encryptedBytes.subarray(12);
    const key = await importRavenGuardianKey();
    const decrypted = await webcrypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv
        },
        key,
        ciphertext
    );

    return Buffer.from(decrypted);
};

const tryDecodeRavenGuardianBytes = (bytes) => {
    const rawText = TEXT_DECODER.decode(Buffer.from(bytes));
    const rawPreview = previewText(rawText);
    const rawBytesPreview = previewBytes(bytes);

    try {
        const decoded = JSON.parse(rawText);

        return {
            decoded,
            decodeMethod: 'json',
            jsonParseSucceeded: true,
            messagePackDecodeSucceeded: false,
            frontendDecodeSucceeded: false,
            rawPreview,
            rawBytesPreview
        };
    } catch {}

    try {
        const decoded = decode(Buffer.from(bytes));

        return {
            decoded,
            decodeMethod: 'messagepack',
            jsonParseSucceeded: false,
            messagePackDecodeSucceeded: true,
            frontendDecodeSucceeded: 'messagepack',
            rawPreview,
            rawBytesPreview
        };
    } catch {
        return {
            decoded: {
                __needsDecoder: true,
                rawPreview,
                rawBytesPreview
            },
            decodeMethod: null,
            jsonParseSucceeded: false,
            messagePackDecodeSucceeded: false,
            frontendDecodeSucceeded: 'not implemented',
            rawPreview,
            rawBytesPreview
        };
    }
};

const buildFetchResult = ({
    endpoint,
    status,
    contentType,
    encryptedByteLength,
    decryptedBytes,
    decodedResult
}) => {
    return {
        endpoint,
        ok: true,
        status,
        contentType,
        encryptedByteLength,
        decryptedByteLength: decryptedBytes.length,
        decodeMethod: decodedResult.decodeMethod,
        jsonParseSucceeded: decodedResult.jsonParseSucceeded,
        messagePackDecodeSucceeded: decodedResult.messagePackDecodeSucceeded,
        frontendDecodeSucceeded: decodedResult.frontendDecodeSucceeded,
        finalObjectKeys: getObjectKeys(decodedResult.decoded),
        finalArrayLength: getArrayLength(decodedResult.decoded),
        firstArrayItemKeys: getFirstArrayItemKeys(decodedResult.decoded),
        first100DecryptedBytesPreview: decodedResult.rawBytesPreview,
        textDecoderPreview: decodedResult.rawPreview,
        decoded: decodedResult.decoded
    };
};

const fetchRavenGuardianEndpoint = async (path) => {
    const endpoint = normalizeEndpointPath(path);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const response = await fetch(`${RAVEN_GUARDIAN_BASE_URL}/${endpoint}`, {
            headers: {
                Accept: 'application/octet-stream',
                Origin: 'https://ravenguardian.com',
                Referer: 'https://ravenguardian.com/',
                'User-Agent': 'Mozilla/5.0'
            },
            signal: controller.signal
        });
        const contentType = response.headers.get('content-type') || '';
        const responseBytes = Buffer.from(await response.arrayBuffer());

        if (!response.ok) {
            console.error('[RavenGuardian Debug] Non-OK response', {
                endpoint,
                status: response.status,
                statusText: response.statusText,
                headers: getUsefulResponseHeaders(response.headers)
            });

            throw new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
        }

        if (contentType.toLowerCase().includes('application/json')) {
            const decodedResult = tryDecodeRavenGuardianBytes(responseBytes);

            return buildFetchResult({
                endpoint,
                status: response.status,
                contentType,
                encryptedByteLength: responseBytes.length,
                decryptedBytes: responseBytes,
                decodedResult
            });
        }

        const decryptedBytes = await decryptRavenGuardian(responseBytes);
        const decodedResult = tryDecodeRavenGuardianBytes(decryptedBytes);

        return buildFetchResult({
            endpoint,
            status: response.status,
            contentType,
            encryptedByteLength: responseBytes.length,
            decryptedBytes,
            decodedResult
        });
    } finally {
        clearTimeout(timeout);
    }
};

const debugRavenGuardianEndpoints = async () => {
    const results = [];

    for (const endpoint of RAVEN_GUARDIAN_ENDPOINTS) {
        try {
            results.push(await fetchRavenGuardianEndpoint(endpoint));
        } catch (err) {
            results.push({
                endpoint,
                ok: false,
                error: formatError(err)
            });
        }
    }

    return results;
};

const getUsableDecodedPayload = (result) => {
    if (!result?.decoded || result.decoded.__needsDecoder) return null;
    return result.decoded;
};

const fetchDashboardEndpoint = async (endpoint, errors) => {
    try {
        const result = await fetchRavenGuardianEndpoint(endpoint);
        const payload = getUsableDecodedPayload(result);

        if (!payload) {
            errors.push({
                endpoint,
                error: 'Decoded payload is not usable yet.'
            });
        }

        return payload;
    } catch (err) {
        errors.push({
            endpoint,
            error: formatError(err)
        });

        return null;
    }
};

const getRavenGuardianDashboard = async () => {
    const errors = [];

    const [bossbounty, expedition, tyrant, tokenPriceHistory] = await Promise.all([
        fetchDashboardEndpoint(ENDPOINTS.bossBounty, errors),
        fetchDashboardEndpoint(ENDPOINTS.expedition, errors),
        fetchDashboardEndpoint(ENDPOINTS.tyrant, errors),
        fetchDashboardEndpoint(ENDPOINTS.tokenPriceHistory, errors)
    ]);

    return {
        bossbounty,
        expedition,
        tyrant,
        tokenPriceHistory,
        monolith: getMonolithTimes(),
        feedTheMunk: getFeedTheMunk(),
        errors
    };
};

const formatValue = (value, fallback = 'Unknown') => {
    if (value === null || value === undefined || value === '') return fallback;
    return String(value);
};

const escapeBackticks = (value) => {
    return formatValue(value).replace(/`/g, "'");
};

const formatBoldValue = (value) => {
    return `**${formatValue(value)}**`;
};

const formatCodeValue = (value) => {
    return `\`${escapeBackticks(value)}\``;
};

const formatUtcTime = (value) => {
    if (!value) return 'Unknown';

    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return 'Unknown';

    const day = String(date.getUTCDate()).padStart(2, '0');
    const month = date.toLocaleString('en-US', {
        month: 'short',
        timeZone: 'UTC'
    });
    const year = date.getUTCFullYear();
    const hour = String(date.getUTCHours()).padStart(2, '0');
    const minute = String(date.getUTCMinutes()).padStart(2, '0');

    return `${day} ${month} ${year} • ${hour}:${minute} UTC`;
};

const getLatestImmutablePrice = (tokenPriceHistory) => {
    const immutablePrices = tokenPriceHistory?.Immutable;
    return Array.isArray(immutablePrices) && immutablePrices.length ? immutablePrices[0] : null;
};

const formatPrice = (priceUSD) => {
    const price = formatValue(priceUSD);
    if (price === 'Unknown') return price;
    return price.startsWith('$') ? price : `$${price}`;
};

const formatMonolithField = (monolith) => {
    const active = monolith?.active;
    const next = monolith?.next;

    if (active) {
        return [
            '**Active now**',
            `Ends: ${formatCodeValue(formatUtcTime(active.end))}`,
            `Next: ${formatCodeValue(formatUtcTime(next?.start))}`
        ].join('\n');
    }

    return [
        '**Not active**',
        `Next spawn: ${formatCodeValue(formatUtcTime(next?.start))}`
    ].join('\n');
};

const formatRavenGuardianEmbed = (data) => {
    const bossbounty = data?.bossbounty || {};
    const expedition = data?.expedition || {};
    const tyrant = data?.tyrant || {};
    const latestImmutable = getLatestImmutablePrice(data?.tokenPriceHistory);
    const feedTheMunk = data?.feedTheMunk || {};

    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('RavenGuardian Daily Update')
        .setDescription('Latest RavenQuest rotation snapshot.')
        .addFields(
            {
                name: '🔥 Boss Bounty',
                value: [
                    formatBoldValue(bossbounty.boss),
                    `Last update: ${formatCodeValue(formatUtcTime(bossbounty.updatedAt))}`
                ].join('\n'),
                inline: false
            },
            {
                name: '👑 Tyrant Boss',
                value: [
                    formatBoldValue(tyrant.tyrant),
                    `Region: ${formatCodeValue(tyrant.region)}`,
                    `Last update: ${formatCodeValue(formatUtcTime(tyrant.updatedAt))}`
                ].join('\n'),
                inline: false
            },
            {
                name: '🧭 Expedition',
                value: [
                    formatBoldValue(expedition.expedition),
                    `Region: ${formatCodeValue(expedition.region)}`,
                    `Last update: ${formatCodeValue(formatUtcTime(expedition.updatedAt))}`
                ].join('\n'),
                inline: false
            },
            {
                name: '⏳ Monolith',
                value: formatMonolithField(data?.monolith),
                inline: false
            },
            {
                name: '🍲 Feed the Munk',
                value: [
                    formatBoldValue(feedTheMunk.profession),
                    `Current rotation since: ${formatCodeValue(formatUtcTime(feedTheMunk.anchorTimeUtc))}`
                ].join('\n'),
                inline: false
            },
            {
                name: '💰 QUEST Price',
                value: [
                    formatBoldValue(formatPrice(latestImmutable?.priceUSD)),
                    `Price update: ${formatCodeValue(formatUtcTime(latestImmutable?.updatedAt))}`
                ].join('\n'),
                inline: false
            }
        )
        .setImage(RAVEN_GUARDIAN_IMAGE_URL)
        .setFooter({ text: 'Tempus Genesis • RavenQuest System' })
        .setTimestamp();
};

const hasRavenGuardianApiData = (dashboard) => {
    return Boolean(dashboard?.bossbounty || dashboard?.expedition || dashboard?.tyrant || dashboard?.tokenPriceHistory);
};

const formatRavenGuardianFallbackEmbed = () => {
    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('RavenGuardian data is temporarily unavailable.')
        .setFooter({ text: 'Tempus Genesis • RavenQuest System' })
        .setTimestamp();
};

const getRavenGuardianChannel = async (client) => {
    const channelId = process.env.RAVENGUARDIAN_CHANNEL_ID?.trim();

    if (!channelId) {
        console.error('[RavenGuardian Scheduler] RAVENGUARDIAN_CHANNEL_ID is not configured.');
        return null;
    }

    const channel = client.channels.cache.get(channelId)
        || await client.channels.fetch(channelId).catch(() => null);

    if (!channel || typeof channel.isTextBased !== 'function' || !channel.isTextBased()) {
        console.error('[RavenGuardian Scheduler] Channel missing or not text-based:', channelId);
        return null;
    }

    return channel;
};

const sendRavenGuardianUpdate = async (client, { mentionRole = true, source = 'scheduled' } = {}) => {
    const channel = await getRavenGuardianChannel(client);
    if (!channel) return false;

    const mentionRoleId = process.env.RAVENGUARDIAN_MENTION_ROLE_ID?.trim();
    const content = mentionRole && mentionRoleId ? `<@&${mentionRoleId}>` : undefined;
    const allowedMentions = mentionRole && mentionRoleId
        ? { roles: [mentionRoleId] }
        : { parse: [] };

    try {
        const dashboard = await getRavenGuardianDashboard();
        const embed = hasRavenGuardianApiData(dashboard)
            ? formatRavenGuardianEmbed(dashboard)
            : formatRavenGuardianFallbackEmbed();

        if (dashboard.errors?.length) {
            console.log(`[RavenGuardian Scheduler] ${source} update partial errors:`, dashboard.errors);
        }

        await channel.send({
            content,
            embeds: [embed],
            allowedMentions
        });

        console.log(`[RavenGuardian Scheduler] ${source} update sent.`);
        return true;
    } catch (err) {
        console.error(`[RavenGuardian Scheduler] ${source} update failed:`, err);

        await channel.send({
            content,
            embeds: [formatRavenGuardianFallbackEmbed()],
            allowedMentions
        }).catch((sendErr) => {
            console.error('[RavenGuardian Scheduler] Failed to send fallback embed:', sendErr);
        });

        return false;
    }
};

const startRavenGuardianScheduler = (client) => {
    if (ravenGuardianSchedulerStarted) {
        console.log('[RavenGuardian Scheduler] Scheduler already started. Skipping duplicate registration.');
        return ravenGuardianSchedulerTask;
    }

    ravenGuardianSchedulerStarted = true;
    ravenGuardianSchedulerTask = cron.schedule(RAVEN_GUARDIAN_SCHEDULE, () => {
        sendRavenGuardianUpdate(client, {
            mentionRole: true,
            source: 'scheduled'
        }).catch((err) => {
            console.error('[RavenGuardian Scheduler] Scheduled run crashed:', err);
        });
    }, {
        timezone: RAVEN_GUARDIAN_TIMEZONE
    });

    console.log(`[RavenGuardian Scheduler] Started cron ${RAVEN_GUARDIAN_SCHEDULE} (${RAVEN_GUARDIAN_TIMEZONE}).`);

    if (envFlag('RAVENGUARDIAN_RUN_ON_STARTUP')) {
        sendRavenGuardianUpdate(client, {
            mentionRole: envFlag('RAVENGUARDIAN_MENTION_ON_STARTUP'),
            source: 'startup'
        }).catch((err) => {
            console.error('[RavenGuardian Scheduler] Startup run crashed:', err);
        });
    }

    return ravenGuardianSchedulerTask;
};

module.exports = {
    ENDPOINTS,
    importRavenGuardianKey,
    decryptRavenGuardian,
    tryDecodeRavenGuardianBytes,
    fetchRavenGuardianEndpoint,
    debugRavenGuardianEndpoints,
    getFeedTheMunk,
    getMonolithTimes,
    getRavenGuardianDashboard,
    formatUtcTime,
    formatRavenGuardianEmbed,
    startRavenGuardianScheduler
};
