const fs = require("fs");
const path = require("path");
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
const MONOLITH_ALERT_THREAD_ID = '1475368989604446348';
const RQ_GUILD_MEMBER_ROLE_ID = '1352760936427159664';
const MONOLITH_ALERT_SCHEDULE = '* * * * *';
const MONOLITH_ALERT_IMAGE_NAME = 'raven-monolith-alert.png';
const MONOLITH_ALERT_IMAGE_PATH = path.join(__dirname, '..', 'assets', MONOLITH_ALERT_IMAGE_NAME);
// Runtime state directory (gitignored via src/data/*.json). The last alerted
// slot key is persisted here so a restart or deploy does NOT reset the duplicate
// guard while a Monolith slot is still active.
const MONOLITH_ALERT_STATE_DIR = path.join(__dirname, '..', 'data');
const MONOLITH_ALERT_STATE_FILE = path.join(MONOLITH_ALERT_STATE_DIR, 'monolith-alert-state.json');
const STALE_WARNING_MS = 12 * 60 * 60 * 1000;
const STALE_CRITICAL_MS = 24 * 60 * 60 * 1000;
let ravenGuardianSchedulerStarted = false;
let ravenGuardianSchedulerTask = null;
let monolithAlertSchedulerStarted = false;
let monolithAlertSchedulerTask = null;
let lastMonolithAlertSlotKey = null;
let monolithAlertStateLoaded = false;

const SECTION_KEYS = {
    bossBounty: 'bossBounty',
    tyrant: 'tyrant',
    expedition: 'expedition',
    monolith: 'monolith',
    feedTheMunk: 'feedTheMunk',
    questPrice: 'questPrice'
};
const RQ_TYPE_TO_SECTION = {
    bounty: SECTION_KEYS.bossBounty,
    tyrant: SECTION_KEYS.tyrant,
    expedition: SECTION_KEYS.expedition,
    monolith: SECTION_KEYS.monolith,
    quest: SECTION_KEYS.feedTheMunk,
    token: SECTION_KEYS.questPrice
};
const RAVEN_GUARDIAN_SECTION_ORDER = [
    SECTION_KEYS.bossBounty,
    SECTION_KEYS.tyrant,
    SECTION_KEYS.expedition,
    SECTION_KEYS.monolith,
    SECTION_KEYS.feedTheMunk,
    SECTION_KEYS.questPrice
];
const ravenGuardianLastKnownGood = new Map();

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

// Actual Monolith spawn time = scheduled start + 90 minutes. This offset, the
// schedule table above, and the noon-anchored weekday mapping are all ported
// verbatim from the RavenGuardian frontend bundle (component QB in
// /assets/index-*.js), which is the real source of truth for Monolith timing.
// There is NO Monolith API endpoint. This port matches the reference site to
// the millisecond (validated across a two-week sweep).
const MONOLITH_SPAWN_OFFSET_MINUTES = 90;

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

const formatDuration = (ms) => {
    const totalMinutes = Math.max(0, Math.floor(Number(ms || 0) / 60_000));

    if (totalMinutes <= 0) return 'Now';

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours <= 0) return `${minutes}m`;
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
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

// ---------------------------------------------------------------------------
// Monolith timing, ported verbatim from the RavenGuardian frontend bundle
// (component QB). The reference site computes spawn times in the browser from
// MONOLITH_SCHEDULE using a noon-anchored "gaming day" plus the +90 minute
// spawn offset; there is no Monolith API endpoint. This port reproduces the
// reference output to the millisecond.
// ---------------------------------------------------------------------------

// Weekday index for the noon-anchored gaming day: shift the instant back 12h,
// then take the UTC weekday. The gaming day runs 12:00 UTC -> 12:00 UTC.
const monolithScheduleWeekday = (now) => {
    const d = new Date(now);
    d.setUTCHours(d.getUTCHours() - 12);
    return d.getUTCDay();
};

// Actual spawn instant = raw scheduled start + the 90 minute offset.
const applyMonolithSpawnOffset = (date) => {
    return new Date(date.getTime() + MONOLITH_SPAWN_OFFSET_MINUTES * 60_000);
};

// Raw scheduled start datetime (before the spawn offset) for a slot, relative
// to `now`, on the noon-anchored gaming day.
const monolithSlotStart = (now, slot) => {
    const weekday = monolithScheduleWeekday(now);
    let daysAhead = slot.day - weekday;
    if (daysAhead < 0) daysAhead += 7;

    const nowHour = new Date(now).getUTCHours();
    const start = new Date(now);
    start.setUTCHours(12, 0, 0, 0);
    if (nowHour < 12) start.setUTCDate(start.getUTCDate() - 1);
    start.setUTCDate(start.getUTCDate() + daysAhead);
    // Slots before noon belong to the following calendar day within the gaming day.
    if (slot.startHour < 12) start.setUTCDate(start.getUTCDate() + 1);
    start.setUTCHours(slot.startHour, slot.startMinute, 0, 0);
    return start;
};

// Slot end datetime (raw endHour:endMinute on the slot's start day; endHour 24
// rolls over to 00:00 the next day via setUTCHours, matching the reference).
const monolithSlotEnd = (rawStart, slot) => {
    const end = new Date(rawStart);
    end.setUTCHours(slot.endHour, slot.endMinute, 0, 0);
    return end;
};

// Sorted list of upcoming spawn instants after `now` (this week + next week).
const monolithUpcomingSpawns = (now) => {
    const spawns = [];

    for (let week = 0; week < 2; week++) {
        for (const slot of MONOLITH_SCHEDULE) {
            const rawStart = monolithSlotStart(now, slot);
            rawStart.setUTCDate(rawStart.getUTCDate() + week * 7);
            spawns.push(applyMonolithSpawnOffset(rawStart));
        }
    }

    return spawns.filter((spawn) => spawn > now).sort((a, b) => a.getTime() - b.getTime());
};

// If a Monolith is currently active (now between its spawn instant and the slot
// end), return { start: spawnInstant, end: slotEnd }; otherwise null.
const monolithActiveSlot = (now) => {
    const weekday = monolithScheduleWeekday(now);

    for (const slot of MONOLITH_SCHEDULE) {
        if (slot.day !== weekday) continue;

        const rawStart = monolithSlotStart(now, slot);
        const spawn = applyMonolithSpawnOffset(rawStart);
        const end = monolithSlotEnd(rawStart, slot);

        if (now >= spawn && now < end) {
            return { start: spawn, end };
        }
    }

    return null;
};

function getMonolithTimes(now = new Date()) {
    const upcoming = monolithUpcomingSpawns(now);

    return {
        active: monolithActiveSlot(now),
        next: upcoming[0] ? { start: upcoming[0] } : null,
        afterNext: upcoming[1] ? { start: upcoming[1] } : null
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

            const error = new Error(`HTTP ${response.status} ${response.statusText || ''}`.trim());
            error.status = response.status;
            error.statusText = response.statusText;
            error.endpoint = endpoint;
            throw error;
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

const isPlainObject = (value) => {
    return Boolean(value)
        && typeof value === 'object'
        && !Array.isArray(value)
        && !(value instanceof Date);
};

const hasKnownValue = (value) => {
    if (Array.isArray(value)) return value.length > 0;
    if (value instanceof Date) return !Number.isNaN(value.getTime());
    return value !== null && value !== undefined && value !== '' && value !== 'Unknown';
};

const hasAnyKnownValue = (value, keys) => {
    if (!isPlainObject(value)) return false;
    return keys.some((key) => hasKnownValue(value[key]));
};

const findUsableObject = (value, keys, depth = 0) => {
    if (depth > 3 || !value) return null;

    if (Array.isArray(value)) {
        return value.find((item) => hasAnyKnownValue(item, keys)) || null;
    }

    if (!isPlainObject(value)) return null;
    if (hasAnyKnownValue(value, keys)) return value;

    for (const nested of Object.values(value)) {
        const found = findUsableObject(nested, keys, depth + 1);
        if (found) return found;
    }

    return null;
};

const normalizeSingleObjectPayload = (payload, keys) => {
    return findUsableObject(payload, keys);
};

const describePayloadShape = (payload) => {
    if (Array.isArray(payload)) {
        return `array length=${payload.length}; firstKeys=${getFirstArrayItemKeys(payload).join(', ') || 'none'}`;
    }

    if (isPlainObject(payload)) {
        return `keys=${Object.keys(payload).slice(0, 12).join(', ') || 'none'}`;
    }

    return `type=${typeof payload}`;
};

const getLatestQuestPriceItem = (tokenPriceHistory) => {
    const immutablePrices = tokenPriceHistory?.Immutable;
    return Array.isArray(immutablePrices) && immutablePrices.length ? immutablePrices[0] : null;
};

const normalizeQuestPricePayload = (payload) => {
    if (isPlainObject(payload) && Array.isArray(payload.Immutable)) return payload;

    const wrappedHistory = findUsableObject(payload, ['Immutable']);
    if (wrappedHistory && Array.isArray(wrappedHistory.Immutable)) return wrappedHistory;

    if (Array.isArray(payload)) {
        return {
            Immutable: payload
        };
    }

    const singlePrice = findUsableObject(payload, ['priceUSD', 'updatedAt']);
    if (singlePrice) {
        return {
            Immutable: [singlePrice]
        };
    }

    return null;
};

const isBossBountyUsable = (payload) => {
    return hasKnownValue(payload?.boss);
};

const isTyrantUsable = (payload) => {
    return hasKnownValue(payload?.tyrant);
};

const isExpeditionUsable = (payload) => {
    return hasKnownValue(payload?.expedition);
};

const isQuestPriceUsable = (payload) => {
    const latest = getLatestQuestPriceItem(payload);
    return hasKnownValue(latest?.priceUSD);
};

const isMonolithUsable = (payload) => {
    return Boolean(payload?.active || payload?.next || payload?.afterNext);
};

const isFeedTheMunkUsable = (payload) => {
    return hasKnownValue(payload?.profession);
};

const cacheSectionData = (section, data, isUsable) => {
    if (!isUsable(data)) return false;

    ravenGuardianLastKnownGood.set(section, {
        data,
        cachedAt: new Date().toISOString()
    });

    return true;
};

const buildSectionResult = ({
    section,
    endpoint = null,
    data = null,
    fetchSuccess = false,
    httpStatus = null,
    parserUsable = false,
    cacheUsed = false,
    cachedAt = null,
    checkedAt = new Date().toISOString(),
    reason = null
}) => {
    const result = {
        section,
        endpoint,
        data,
        fetchSuccess,
        httpStatus,
        parserUsable,
        cacheUsed,
        cachedAt,
        checkedAt,
        reason
    };
    const cacheAgeMs = cacheUsed && cachedAt
        ? new Date(checkedAt).getTime() - new Date(cachedAt).getTime()
        : null;

    console.log('[RavenGuardian Section]', {
        section,
        fetch: fetchSuccess ? 'success' : 'fail',
        httpStatus,
        parserUsable,
        cacheUsed,
        cacheAge: cacheAgeMs === null || Number.isNaN(cacheAgeMs) ? null : formatDuration(cacheAgeMs),
        reason: reason || null
    });

    return result;
};

const buildSectionResultWithCacheFallback = ({
    section,
    endpoint = null,
    fetchSuccess = false,
    httpStatus = null,
    parserUsable = false,
    reason
}) => {
    const cached = ravenGuardianLastKnownGood.get(section);

    if (cached) {
        return buildSectionResult({
            section,
            endpoint,
            data: cached.data,
            fetchSuccess,
            httpStatus,
            parserUsable,
            cacheUsed: true,
            cachedAt: cached.cachedAt,
            reason
        });
    }

    return buildSectionResult({
        section,
        endpoint,
        data: null,
        fetchSuccess,
        httpStatus,
        parserUsable,
        cacheUsed: false,
        reason
    });
};

const fetchEndpointSection = async ({
    section,
    endpoint,
    normalize,
    isUsable
}) => {
    try {
        const result = await fetchRavenGuardianEndpoint(endpoint);
        const payload = getUsableDecodedPayload(result);

        if (!payload) {
            return buildSectionResultWithCacheFallback({
                section,
                endpoint,
                fetchSuccess: true,
                httpStatus: result.status,
                parserUsable: false,
                reason: 'Decoded payload is not usable yet.'
            });
        }

        const normalizedPayload = normalize(payload);
        const parserUsable = isUsable(normalizedPayload);

        if (!parserUsable) {
            return buildSectionResultWithCacheFallback({
                section,
                endpoint,
                fetchSuccess: true,
                httpStatus: result.status,
                parserUsable: false,
                reason: `Decoded payload did not contain usable section data. Shape: ${describePayloadShape(payload)}`
            });
        }

        cacheSectionData(section, normalizedPayload, isUsable);

        return buildSectionResult({
            section,
            endpoint,
            data: normalizedPayload,
            fetchSuccess: true,
            httpStatus: result.status,
            parserUsable: true,
            cacheUsed: false
        });
    } catch (err) {
        return buildSectionResultWithCacheFallback({
            section,
            endpoint,
            fetchSuccess: false,
            httpStatus: err?.status || null,
            parserUsable: false,
            reason: formatError(err)
        });
    }
};

const fetchLocalSection = async ({ section, getData, isUsable }) => {
    try {
        const data = getData();
        const parserUsable = isUsable(data);

        if (!parserUsable) {
            return buildSectionResultWithCacheFallback({
                section,
                fetchSuccess: true,
                parserUsable: false,
                reason: 'Local section data is not usable.'
            });
        }

        cacheSectionData(section, data, isUsable);

        return buildSectionResult({
            section,
            data,
            fetchSuccess: true,
            parserUsable: true,
            cacheUsed: false
        });
    } catch (err) {
        return buildSectionResultWithCacheFallback({
            section,
            fetchSuccess: false,
            parserUsable: false,
            reason: formatError(err)
        });
    }
};

const fetchBossBounty = () => {
    return fetchEndpointSection({
        section: SECTION_KEYS.bossBounty,
        endpoint: ENDPOINTS.bossBounty,
        normalize: (payload) => normalizeSingleObjectPayload(payload, ['boss']),
        isUsable: isBossBountyUsable
    });
};

const fetchTyrantBoss = () => {
    return fetchEndpointSection({
        section: SECTION_KEYS.tyrant,
        endpoint: ENDPOINTS.tyrant,
        normalize: (payload) => normalizeSingleObjectPayload(payload, ['tyrant']),
        isUsable: isTyrantUsable
    });
};

const fetchExpedition = () => {
    return fetchEndpointSection({
        section: SECTION_KEYS.expedition,
        endpoint: ENDPOINTS.expedition,
        normalize: (payload) => normalizeSingleObjectPayload(payload, ['expedition']),
        isUsable: isExpeditionUsable
    });
};

const fetchQuestPrice = () => {
    return fetchEndpointSection({
        section: SECTION_KEYS.questPrice,
        endpoint: ENDPOINTS.tokenPriceHistory,
        normalize: normalizeQuestPricePayload,
        isUsable: isQuestPriceUsable
    });
};

const fetchMonolith = () => {
    return fetchLocalSection({
        section: SECTION_KEYS.monolith,
        getData: () => getMonolithTimes(),
        isUsable: isMonolithUsable
    });
};

const fetchFeedTheMunk = () => {
    return fetchLocalSection({
        section: SECTION_KEYS.feedTheMunk,
        getData: () => getFeedTheMunk(),
        isUsable: isFeedTheMunkUsable
    });
};

const RAVEN_GUARDIAN_SECTION_TASKS = [
    { section: SECTION_KEYS.bossBounty, fetcher: fetchBossBounty },
    { section: SECTION_KEYS.tyrant, fetcher: fetchTyrantBoss },
    { section: SECTION_KEYS.expedition, fetcher: fetchExpedition },
    { section: SECTION_KEYS.monolith, fetcher: fetchMonolith },
    { section: SECTION_KEYS.feedTheMunk, fetcher: fetchFeedTheMunk },
    { section: SECTION_KEYS.questPrice, fetcher: fetchQuestPrice }
];

const SECTION_FETCHERS = RAVEN_GUARDIAN_SECTION_TASKS.reduce((fetchers, task) => {
    fetchers[task.section] = task.fetcher;
    return fetchers;
}, {});

const normalizeSectionKey = (sectionOrType) => {
    return RQ_TYPE_TO_SECTION[sectionOrType] || sectionOrType;
};

const collectSectionErrors = (sectionResults, extraErrors = []) => {
    const errors = [...extraErrors];

    for (const result of Object.values(sectionResults)) {
        if (result?.reason) {
            errors.push({
                section: result.section,
                endpoint: result.endpoint,
                error: result.reason,
                cacheUsed: result.cacheUsed
            });
        }
    }

    return errors;
};

const buildDashboardFromSectionResults = (sectionResults, extraErrors = []) => {
    return {
        bossbounty: sectionResults[SECTION_KEYS.bossBounty]?.data || null,
        expedition: sectionResults[SECTION_KEYS.expedition]?.data || null,
        tyrant: sectionResults[SECTION_KEYS.tyrant]?.data || null,
        tokenPriceHistory: sectionResults[SECTION_KEYS.questPrice]?.data || null,
        monolith: sectionResults[SECTION_KEYS.monolith]?.data || null,
        feedTheMunk: sectionResults[SECTION_KEYS.feedTheMunk]?.data || null,
        sectionResults,
        errors: collectSectionErrors(sectionResults, extraErrors)
    };
};

const getRavenGuardianDashboard = async () => {
    const settledResults = await Promise.allSettled(
        RAVEN_GUARDIAN_SECTION_TASKS.map((task) => task.fetcher())
    );
    const sectionResults = {};
    const errors = [];

    settledResults.forEach((settledResult, index) => {
        const task = RAVEN_GUARDIAN_SECTION_TASKS[index];

        if (settledResult.status === 'fulfilled') {
            sectionResults[task.section] = settledResult.value;
            return;
        }

        const result = buildSectionResultWithCacheFallback({
            section: task.section,
            fetchSuccess: false,
            httpStatus: settledResult.reason?.status || null,
            parserUsable: false,
            reason: formatError(settledResult.reason)
        });

        sectionResults[task.section] = result;
    });

    return buildDashboardFromSectionResults(sectionResults, errors);
};

const getRavenGuardianSectionDashboard = async (sectionOrType) => {
    const section = normalizeSectionKey(sectionOrType);
    const fetcher = SECTION_FETCHERS[section];

    if (!fetcher) {
        throw new Error(`Unknown RavenGuardian section: ${sectionOrType}`);
    }

    const result = await fetcher();
    return buildDashboardFromSectionResults({
        [section]: result
    });
};

const summarizeRavenGuardianDashboard = (dashboard) => {
    return RAVEN_GUARDIAN_SECTION_ORDER.map((section) => {
        const result = dashboard?.sectionResults?.[section];

        return {
            section,
            available: Boolean(result?.data),
            fetch: result?.fetchSuccess ? 'success' : 'fail',
            httpStatus: result?.httpStatus || null,
            parserUsable: Boolean(result?.parserUsable),
            cacheUsed: Boolean(result?.cacheUsed),
            cacheAge: result?.cacheUsed && result?.cachedAt
                ? formatDuration(new Date(result.checkedAt || Date.now()).getTime() - new Date(result.cachedAt).getTime())
                : null,
            reason: result?.reason || null
        };
    });
};

const logRavenGuardianDashboardSummary = (dashboard, source = 'dashboard') => {
    console.log(`[RavenGuardian] ${source} summary`, summarizeRavenGuardianDashboard(dashboard));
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

const getValidDate = (value) => {
    if (!value) return null;

    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

const formatCountdownTo = (value, now = new Date()) => {
    const date = getValidDate(value);
    if (!date) return 'Unknown';

    return formatDuration(date.getTime() - now.getTime());
};

const getFreshnessLines = (result, sourceTimestamp, freshLabel = 'Last update') => {
    const sourceDate = getValidDate(sourceTimestamp);
    const checkedDate = getValidDate(result?.checkedAt) || new Date();

    if (result?.cacheUsed) {
        const ageMs = sourceDate
            ? checkedDate.getTime() - sourceDate.getTime()
            : null;
        const lines = [
            'Status: `Last known`',
            `Last data update: ${formatCodeValue(formatUtcTime(sourceTimestamp))}`,
            `Bot checked: ${formatCodeValue(formatUtcTime(checkedDate))}`,
            `Data age: ${formatCodeValue(ageMs === null ? 'Unknown' : formatDuration(ageMs))}`
        ];

        if (ageMs !== null && ageMs >= STALE_CRITICAL_MS) {
            lines.push('Data stale, check manually');
        } else if (ageMs !== null && ageMs >= STALE_WARNING_MS) {
            lines.push('Data may be stale');
        }

        return lines;
    }

    if (result && (!result.fetchSuccess || !result.parserUsable)) {
        return [
            'Status: `Unavailable`',
            `Reason: ${formatCodeValue(result.reason || 'Unknown')}`
        ];
    }

    return [
        'Status: `Fresh`',
        `${freshLabel}: ${formatCodeValue(formatUtcTime(sourceTimestamp))}`
    ];
};

const getLatestImmutablePrice = (tokenPriceHistory) => getLatestQuestPriceItem(tokenPriceHistory);

const formatPrice = (priceUSD) => {
    const price = formatValue(priceUSD);
    if (price === 'Unknown') return price;
    return price.startsWith('$') ? price : `$${price}`;
};

const getLegacySectionPayload = (dashboard, section) => {
    const legacyMap = {
        [SECTION_KEYS.bossBounty]: dashboard?.bossbounty,
        [SECTION_KEYS.tyrant]: dashboard?.tyrant,
        [SECTION_KEYS.expedition]: dashboard?.expedition,
        [SECTION_KEYS.monolith]: dashboard?.monolith,
        [SECTION_KEYS.feedTheMunk]: dashboard?.feedTheMunk,
        [SECTION_KEYS.questPrice]: dashboard?.tokenPriceHistory
    };

    return legacyMap[section] || null;
};

const getSectionRenderState = (dashboard, section) => {
    const result = dashboard?.sectionResults?.[section] || null;
    const data = result?.data || getLegacySectionPayload(dashboard, section) || null;

    return {
        result,
        data
    };
};

// Length of the Monolith war / pre-war window. The Monolith is treated as
// "active" only for this short window starting at a spawn time, NOT for the
// whole scheduled slot.
// Monolith display, matching the RavenGuardian reference site. monolith.active
// is the real active state (now between a spawn instant and its slot end);
// next/afterNext are the real upcoming spawn instants (validated against the
// reference frontend). The countdown is computed against `now`.
const formatMonolithField = (monolith, result = null, now = new Date()) => {
    const active = monolith?.active || null;
    const next = monolith?.next || null;
    const afterNext = monolith?.afterNext || null;
    const isActive = Boolean(getValidDate(active?.start));
    const lines = [];

    if (isActive) {
        lines.push(
            '**Active now**',
            ...(result?.cacheUsed ? getFreshnessLines(result, active.start) : ['Status: `Fresh`']),
            `Active until: ${formatCodeValue(formatCountdownTo(active.end, now))}`,
            `Next spawn in: ${formatCodeValue(formatCountdownTo(next?.start, now))}`
        );
    } else {
        lines.push(
            '**Next Monolith**',
            ...(result?.cacheUsed ? getFreshnessLines(result, next?.start) : ['Status: `Fresh`']),
            `Starts in: ${formatCodeValue(formatCountdownTo(next?.start, now))}`,
            `After next: ${formatCodeValue(formatCountdownTo(afterNext?.start, now))}`
        );
    }

    // Concise diagnostics for VPS logs. Never dump full payloads.
    console.log('[Monolith Debug]', {
        statusLabel: isActive ? 'Active now' : 'Next Monolith',
        active: isActive,
        activeStart: active?.start ? new Date(active.start).toISOString() : null,
        activeEnd: active?.end ? new Date(active.end).toISOString() : null,
        nextSpawn: next?.start ? new Date(next.start).toISOString() : null,
        afterNextSpawn: afterNext?.start ? new Date(afterNext.start).toISOString() : null,
        startsIn: formatCountdownTo(next?.start, now),
        afterNextIn: formatCountdownTo(afterNext?.start, now),
        cacheUsed: Boolean(result?.cacheUsed)
    });

    return lines.join('\n');
};

const buildRavenGuardianSectionMap = (dashboard) => {
    const bossState = getSectionRenderState(dashboard, SECTION_KEYS.bossBounty);
    const tyrantState = getSectionRenderState(dashboard, SECTION_KEYS.tyrant);
    const expeditionState = getSectionRenderState(dashboard, SECTION_KEYS.expedition);
    const monolithState = getSectionRenderState(dashboard, SECTION_KEYS.monolith);
    const feedTheMunkState = getSectionRenderState(dashboard, SECTION_KEYS.feedTheMunk);
    const questPriceState = getSectionRenderState(dashboard, SECTION_KEYS.questPrice);
    const bossbounty = bossState.data || {};
    const tyrant = tyrantState.data || {};
    const expedition = expeditionState.data || {};
    const feedTheMunk = feedTheMunkState.data || {};
    const latestImmutable = getLatestImmutablePrice(questPriceState.data);

    return {
        bounty: {
            name: '🔥 Boss Bounty',
            value: [
                formatBoldValue(bossbounty.boss),
                ...getFreshnessLines(bossState.result, bossbounty.updatedAt)
            ].join('\n')
        },
        tyrant: {
            name: '👑 Tyrant Boss',
            value: [
                formatBoldValue(tyrant.tyrant),
                `Region: ${formatCodeValue(tyrant.region)}`,
                ...getFreshnessLines(tyrantState.result, tyrant.updatedAt)
            ].join('\n')
        },
        expedition: {
            name: '🧭 Expedition',
            value: [
                formatBoldValue(expedition.expedition),
                `Region: ${formatCodeValue(expedition.region)}`,
                ...getFreshnessLines(expeditionState.result, expedition.updatedAt)
            ].join('\n')
        },
        monolith: {
            name: '⏳ Monolith',
            value: formatMonolithField(monolithState.data, monolithState.result)
        },
        quest: {
            name: '🍲 Feed the Munk',
            value: [
                formatBoldValue(feedTheMunk.profession),
                ...getFreshnessLines(feedTheMunkState.result, feedTheMunk.anchorTimeUtc, 'Current rotation since')
            ].join('\n')
        },
        token: {
            name: '💰 QUEST Price',
            value: [
                formatBoldValue(formatPrice(latestImmutable?.priceUSD)),
                ...getFreshnessLines(questPriceState.result, latestImmutable?.updatedAt, 'Price update')
            ].join('\n')
        }
    };
};

const getRavenGuardianFieldKeys = (type = 'all') => {
    if (type === 'all' || type === 'call') {
        return ['bounty', 'tyrant', 'expedition', 'monolith', 'quest', 'token'];
    }

    return [type];
};

const buildRavenGuardianFields = (dashboard, type = 'all') => {
    const sections = buildRavenGuardianSectionMap(dashboard);

    return getRavenGuardianFieldKeys(type)
        .map((key) => sections[key])
        .filter(Boolean)
        .map((field) => ({
            ...field,
            inline: false
        }));
};

const formatRavenGuardianEmbed = (data) => {
    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('RavenGuardian Daily Update')
        .setDescription('Latest RavenQuest rotation snapshot.')
        .addFields(buildRavenGuardianFields(data, 'all'))
        .setImage(RAVEN_GUARDIAN_IMAGE_URL)
        .setFooter({ text: 'Tempus Genesis • RavenQuest System' })
        .setTimestamp();
};

const formatRavenGuardianSectionEmbed = (dashboard, type = 'all') => {
    const normalizedType = type === 'call' ? 'all' : type;
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setFooter({ text: 'Tempus Genesis • RavenQuest System' })
        .setTimestamp();

    if (normalizedType === 'all') {
        embed
            .setTitle('RavenQuest Snapshot')
            .setDescription('Latest RavenQuest rotation snapshot.')
            .addFields(buildRavenGuardianFields(dashboard, 'all'));

        return embed;
    }

    // Single section view: the section name is the embed title, and its body is
    // the description. We do NOT also add it as a field, which previously made
    // the heading (for example "⏳ Monolith") render twice.
    const sections = buildRavenGuardianSectionMap(dashboard);
    const key = getRavenGuardianFieldKeys(normalizedType)[0];
    const section = sections[key];

    if (section) {
        embed.setTitle(section.name).setDescription(section.value);
    } else {
        embed.setTitle('RavenQuest Snapshot').setDescription('Section data is unavailable.');
    }

    return embed;
};

const hasRavenGuardianApiData = (dashboard) => {
    return Object.values(dashboard?.sectionResults || {}).some((result) => Boolean(result?.data));
};

const formatRavenGuardianFallbackEmbed = () => {
    return new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('RavenGuardian data is temporarily unavailable.')
        .setFooter({ text: 'Tempus Genesis • RavenQuest System' })
        .setTimestamp();
};

const formatMonolithAlertEmbed = ({ includeImage = true } = {}) => {
    // The role ping lives only in the message content (see buildMonolithAlertPayload),
    // never in the embed body, so the mention renders exactly once.
    const embed = new EmbedBuilder()
        .setColor('#D4AF37')
        .setTitle('⌛ Monolith has awakened')
        .setDescription([
            'The Monolith is active. The war has begun!',
            '',
            'RQ Guild Members, prepare your route, gather your party, and be ready to contest the area.'
        ].join('\n'))
        .addFields(
            {
                name: 'Status',
                value: 'Active',
                inline: false
            },
            {
                name: 'Call',
                value: 'Rally and move together',
                inline: false
            }
        )
        .setFooter({ text: 'Tempus Genesis • RavenQuest Alert' })
        .setTimestamp();

    if (includeImage) {
        embed.setImage(`attachment://${MONOLITH_ALERT_IMAGE_NAME}`);
    }

    return embed;
};

const buildMonolithAlertPayload = ({ includeImage = true } = {}) => {
    const roleMention = `<@&${RQ_GUILD_MEMBER_ROLE_ID}>`;
    const imageExists = fs.existsSync(MONOLITH_ALERT_IMAGE_PATH);
    const shouldAttachImage = includeImage && imageExists;

    if (includeImage && !imageExists) {
        console.warn(`[Monolith Alert] Image asset missing at ${MONOLITH_ALERT_IMAGE_PATH}. Sending alert without image.`);
    }

    return {
        content: roleMention,
        embeds: [formatMonolithAlertEmbed({ includeImage: shouldAttachImage })],
        files: shouldAttachImage
            ? [
                {
                    attachment: MONOLITH_ALERT_IMAGE_PATH,
                    name: MONOLITH_ALERT_IMAGE_NAME
                }
            ]
            : [],
        allowedMentions: {
            roles: [RQ_GUILD_MEMBER_ROLE_ID]
        }
    };
};

const isChannelSendable = (channel) => {
    if (!channel) return false;
    if (typeof channel.isSendable === 'function') return channel.isSendable();

    return typeof channel.send === 'function'
        && (typeof channel.isTextBased !== 'function' || channel.isTextBased());
};

const getMonolithAlertChannel = async (client) => {
    const channel = await client.channels.fetch(MONOLITH_ALERT_THREAD_ID).catch((err) => {
        console.warn(`[Monolith Alert] Failed to fetch alert thread ${MONOLITH_ALERT_THREAD_ID}:`, formatError(err));
        return null;
    });

    if (!channel) {
        console.warn(`[Monolith Alert] Alert thread ${MONOLITH_ALERT_THREAD_ID} was not found.`);
        return null;
    }

    if (channel.archived) {
        console.warn(`[Monolith Alert] Alert thread ${MONOLITH_ALERT_THREAD_ID} is archived. Skipping alert.`);
        return null;
    }

    if (typeof channel.join === 'function' && channel.joinable) {
        await channel.join().catch((err) => {
            console.warn(`[Monolith Alert] Failed to join thread ${MONOLITH_ALERT_THREAD_ID}:`, formatError(err));
        });
    }

    if (!isChannelSendable(channel)) {
        console.warn(`[Monolith Alert] Alert thread ${MONOLITH_ALERT_THREAD_ID} is not sendable. Skipping alert.`);
        return null;
    }

    return channel;
};

const sendMonolithActiveAlert = async (client) => {
    const channel = await getMonolithAlertChannel(client);
    if (!channel) return false;

    const payload = buildMonolithAlertPayload({ includeImage: true });

    try {
        await channel.send(payload);
    } catch (err) {
        if (!payload.files?.length) {
            console.warn('[Monolith Alert] Failed to send alert:', formatError(err));
            return false;
        }

        console.warn('[Monolith Alert] Failed to send alert image attachment. Retrying without image:', formatError(err));

        const fallbackSent = await channel.send(buildMonolithAlertPayload({ includeImage: false })).then(() => true).catch((sendErr) => {
            console.warn('[Monolith Alert] Failed to send alert without image:', formatError(sendErr));
            return false;
        });

        if (!fallbackSent) return false;
    }

    console.log(`[Monolith Alert] Active alert sent to thread ${MONOLITH_ALERT_THREAD_ID}.`);
    return true;
};

const getMonolithAlertSlotKey = (activeSlot) => {
    if (!activeSlot?.start) return null;

    const start = activeSlot.start instanceof Date
        ? activeSlot.start
        : new Date(activeSlot.start);

    if (Number.isNaN(start.getTime())) return null;
    return start.toISOString();
};

// Load the persisted last-alerted slot key once per process. This is what makes
// the duplicate guard survive a restart/deploy: if the bot comes back up while
// the same Monolith slot is still active, the persisted key prevents a re-alert.
const loadMonolithAlertState = () => {
    if (monolithAlertStateLoaded) return;
    monolithAlertStateLoaded = true;

    try {
        if (fs.existsSync(MONOLITH_ALERT_STATE_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(MONOLITH_ALERT_STATE_FILE, 'utf8'));
            lastMonolithAlertSlotKey = typeof parsed?.lastAlertedSlotKey === 'string'
                ? parsed.lastAlertedSlotKey
                : null;
        }
    } catch (err) {
        console.warn('[Monolith Alert] Could not read alert state, starting fresh:', formatError(err));
        lastMonolithAlertSlotKey = null;
    }
};

// Atomic write (temp then rename) so a crash mid-write never corrupts the file.
const persistMonolithAlertState = () => {
    try {
        if (!fs.existsSync(MONOLITH_ALERT_STATE_DIR)) {
            fs.mkdirSync(MONOLITH_ALERT_STATE_DIR, { recursive: true });
        }

        const tmp = path.join(MONOLITH_ALERT_STATE_DIR, `monolith-alert-state.tmp-${process.pid}.json`);
        fs.writeFileSync(tmp, JSON.stringify({ lastAlertedSlotKey: lastMonolithAlertSlotKey }, null, 2), 'utf8');
        fs.renameSync(tmp, MONOLITH_ALERT_STATE_FILE);
    } catch (err) {
        console.warn('[Monolith Alert] Could not persist alert state:', formatError(err));
    }
};

const setLastMonolithAlertSlotKey = (slotKey) => {
    if (lastMonolithAlertSlotKey === slotKey) return;
    lastMonolithAlertSlotKey = slotKey;
    persistMonolithAlertState();
};

const runMonolithAlertCheck = async (client, now = new Date(), { force = false } = {}) => {
    loadMonolithAlertState();

    const monolith = getMonolithTimes(now);
    const activeSlotKey = getMonolithAlertSlotKey(monolith.active);

    // Force/test mode: bypass the duplicate guard. Only an explicit dev command
    // should pass force, never the scheduler.
    if (force) {
        const sent = await sendMonolithActiveAlert(client);
        if (sent && activeSlotKey) {
            setLastMonolithAlertSlotKey(activeSlotKey);
        }
        console.log(`[Monolith Alert] ${sent ? 'sent' : 'failed'} slot ${activeSlotKey || 'forced-test'} (force)`);
        return sent;
    }

    // Monolith left the active/pre-war state: clear the guard so the next slot
    // can alert, then skip. (No write spam: setter is a no-op when already null.)
    if (!activeSlotKey) {
        setLastMonolithAlertSlotKey(null);
        return false;
    }

    // Same slot already alerted, in this process or a previous one (persisted).
    if (activeSlotKey === lastMonolithAlertSlotKey) {
        console.log(`[Monolith Alert] skipped duplicate slot ${activeSlotKey}`);
        return false;
    }

    const sent = await sendMonolithActiveAlert(client);

    if (sent) {
        setLastMonolithAlertSlotKey(activeSlotKey);
        console.log(`[Monolith Alert] sent slot ${activeSlotKey}`);
    }

    return sent;
};

const startMonolithAlertScheduler = (client) => {
    // The automatic role ping is gated OFF by default. The Monolith timing has
    // just been re-sourced to match the reference site, and the restart/dedupe
    // guard work is still paused, so we do not auto-ping until the timing is
    // confirmed live. Set MONOLITH_ALERT_ENABLED=true in the environment to
    // re-enable once verified. (The /rq display and the force/test path are
    // unaffected by this gate.)
    if (!envFlag('MONOLITH_ALERT_ENABLED')) {
        console.log('[Monolith Alert] Automatic alerts disabled (set MONOLITH_ALERT_ENABLED=true to enable). Skipping scheduler.');
        return null;
    }

    if (monolithAlertSchedulerStarted) {
        console.log('[Monolith Alert] Scheduler already started. Skipping duplicate registration.');
        return monolithAlertSchedulerTask;
    }

    monolithAlertSchedulerStarted = true;
    monolithAlertSchedulerTask = cron.schedule(MONOLITH_ALERT_SCHEDULE, () => {
        runMonolithAlertCheck(client).catch((err) => {
            console.error('[Monolith Alert] Scheduled check crashed:', err);
        });
    }, {
        timezone: 'UTC'
    });

    console.log(`[Monolith Alert] Started cron ${MONOLITH_ALERT_SCHEDULE} (UTC), target thread ${MONOLITH_ALERT_THREAD_ID}.`);
    return monolithAlertSchedulerTask;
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
        logRavenGuardianDashboardSummary(dashboard, `scheduler:${source}`);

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
    startMonolithAlertScheduler(client);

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
    SECTION_KEYS,
    importRavenGuardianKey,
    decryptRavenGuardian,
    tryDecodeRavenGuardianBytes,
    fetchRavenGuardianEndpoint,
    debugRavenGuardianEndpoints,
    fetchBossBounty,
    fetchTyrantBoss,
    fetchExpedition,
    fetchMonolith,
    fetchFeedTheMunk,
    fetchQuestPrice,
    getFeedTheMunk,
    getMonolithTimes,
    getRavenGuardianDashboard,
    getRavenGuardianSectionDashboard,
    summarizeRavenGuardianDashboard,
    logRavenGuardianDashboardSummary,
    formatDuration,
    formatUtcTime,
    formatRavenGuardianEmbed,
    formatRavenGuardianSectionEmbed,
    formatMonolithAlertEmbed,
    getMonolithAlertChannel,
    sendMonolithActiveAlert,
    runMonolithAlertCheck,
    startMonolithAlertScheduler,
    sendRavenGuardianUpdate,
    startRavenGuardianScheduler
};
