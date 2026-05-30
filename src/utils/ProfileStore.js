const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const VOUCHES_FILE = path.join(DATA_DIR, "vouches.json");

// Reputation tiers by vouch count.
const TIERS = [
    { name: "Vanguard", min: 15 },
    { name: "Trusted", min: 5 },
    { name: "Recognized", min: 1 },
    { name: "Drifter", min: 0 }
];

let cache = null;

const ensureDir = () => {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
};

const emptyStore = () => ({});

const emptyRecord = () => ({ voucherIds: [], entries: {} });

const backupCorruptFile = () => {
    try {
        const timestamp = Date.now();
        const target = path.join(DATA_DIR, `vouches.corrupt-${timestamp}.json`);
        fs.renameSync(VOUCHES_FILE, target);
        console.error(`[ProfileStore] Corrupt vouches.json backed up to ${target}`);
    } catch (err) {
        console.error("[ProfileStore] Failed to back up corrupt vouches.json:", err?.message || err);
    }
};

const load = () => {
    if (cache) return cache;

    ensureDir();

    if (!fs.existsSync(VOUCHES_FILE)) {
        cache = emptyStore();
        write(cache);
        return cache;
    }

    try {
        const raw = fs.readFileSync(VOUCHES_FILE, "utf8");
        const parsed = JSON.parse(raw);
        cache = (parsed && typeof parsed === "object") ? parsed : emptyStore();
    } catch (err) {
        console.error("[ProfileStore] vouches.json unreadable, starting fresh:", err?.message || err);
        backupCorruptFile();
        cache = emptyStore();
        write(cache);
    }

    return cache;
};

// Atomic write: write to a temp file then rename over the real file.
const write = (data) => {
    ensureDir();
    const tmp = path.join(DATA_DIR, `vouches.tmp-${process.pid}.json`);
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, VOUCHES_FILE);
    cache = data;
};

const getVouches = (targetId) => {
    const store = load();
    const record = store[targetId];
    if (!record) return emptyRecord();

    return {
        voucherIds: Array.isArray(record.voucherIds) ? record.voucherIds : [],
        entries: (record.entries && typeof record.entries === "object") ? record.entries : {}
    };
};

const hasVouched = (voucherId, targetId) => {
    return getVouches(targetId).voucherIds.includes(voucherId);
};

const getVouchCount = (targetId) => {
    return getVouches(targetId).voucherIds.length;
};

const addVouch = (voucherId, targetId, reason) => {
    const store = load();

    if (!store[targetId]) store[targetId] = emptyRecord();
    const record = store[targetId];

    if (record.voucherIds.includes(voucherId)) {
        return { ok: false, count: record.voucherIds.length, already: true };
    }

    record.voucherIds.push(voucherId);
    record.entries[voucherId] = {
        reason: reason || null,
        at: Date.now()
    };

    write(store);

    return { ok: true, count: record.voucherIds.length, already: false };
};

const removeVouch = (voucherId, targetId) => {
    const store = load();
    const record = store[targetId];

    if (!record || !record.voucherIds.includes(voucherId)) {
        return { ok: false, count: record ? record.voucherIds.length : 0, missing: true };
    }

    record.voucherIds = record.voucherIds.filter((id) => id !== voucherId);
    delete record.entries[voucherId];

    write(store);

    return { ok: true, count: record.voucherIds.length, missing: false };
};

const getTier = (count) => {
    return TIERS.find((tier) => count >= tier.min) || TIERS[TIERS.length - 1];
};

module.exports = {
    getVouches,
    hasVouched,
    addVouch,
    removeVouch,
    getVouchCount,
    getTier
};
