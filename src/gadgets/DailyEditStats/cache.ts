import { addDays, isValidDateKey } from './date';
import type { DateRange } from './types';

/** localStorage 持久化键名。 */
const CACHE_STORAGE_KEY = 'mwgadget:DailyEditStats:v1';

/** 最多保留的缓存用户数（超出按 LRU 淘汰）。 */
const MAX_CACHED_USERS = 15;

/** 单条日计数保留的最大历史天数。 */
const MAX_CACHE_AGE_DAYS = 400;

/** 单个用户×命名空间的全部历史稀疏缓存。 */
interface AllTimeCacheEntry {
    /** 已完整归档的历史截止自然日 `YYYY-MM-DD`（严格早于写入时的今日）。 */
    coveredThrough: string;
    /** 截至 `coveredThrough` 最早一条编辑所在的本地自然日；无编辑时为 `null`。 */
    firstEditDate: string | null;
    /** 仅保留 `count > 0` 的历史自然日计数（稀疏存储，控制 localStorage 体积）。 */
    nonZeroCounts: Record<string, number>;
}

/** 单个用户的缓存记录。 */
interface UserCacheEntry {
    /** 写入时的本地时区偏移（`Date#getTimezoneOffset()`）。 */
    tzOffset: number;
    /** 最近访问毫秒时间戳，用于 LRU 淘汰。 */
    updatedAt: number;
    /** 按命名空间筛选键（`'all'` 或数字字符串）分组的历史自然日计数。 */
    byNamespace: Record<string, Record<string, number>>;
    /** 按命名空间筛选键分组的全部历史稀疏缓存。 */
    allTimeByNamespace?: Record<string, AllTimeCacheEntry>;
}

/** 序列化到 localStorage 的根结构。 */
interface CacheStore {
    version: 1;
    users: Record<string, UserCacheEntry>;
}

/**
 * 安全获取浏览器 `localStorage`；不可用时返回 `null`。
 *
 * @param override 可选外部注入的 Storage（便于测试）
 * @returns Storage 实例或 `null`
 */
const resolveStorage = (override?: Storage): Storage | null => {
    if (override) {
        return override;
    }
    try {
        return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
        return null;
    }
};

const isCacheStore = (value: unknown): value is CacheStore =>
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    value.version === 1 &&
    'users' in value &&
    typeof value.users === 'object' &&
    value.users !== null &&
    !Array.isArray(value.users);

/**
 * 从 Storage 反序列化缓存结构；格式不合法时返回空仓库。
 *
 * @param storage Storage 实例
 * @returns 规范化后的缓存仓库
 */
const loadStore = (storage: Storage | null): CacheStore => {
    if (!storage) {
        return { version: 1, users: {} };
    }
    try {
        const raw = storage.getItem(CACHE_STORAGE_KEY);
        if (!raw) {
            return { version: 1, users: {} };
        }
        const parsed: unknown = JSON.parse(raw);
        if (isCacheStore(parsed)) {
            return parsed;
        }
    } catch {
        // 损坏数据或隐私模式限制时静默降级
    }
    return { version: 1, users: {} };
};

/**
 * 将缓存仓库写回 Storage，写入失败（如配额满）时静默忽略。
 *
 * @param storage Storage 实例
 * @param store 待写入的缓存仓库
 */
const saveStore = (storage: Storage | null, store: CacheStore): void => {
    if (!storage) {
        return;
    }
    try {
        storage.setItem(CACHE_STORAGE_KEY, JSON.stringify(store));
    } catch {
        // 配额满或存储只读时不阻断主流程
    }
};

/**
 * 当缓存用户数超过上限时，按最近访问时间执行 LRU 淘汰，并保证刚写入的用户不被淘汰。
 *
 * @param store 缓存仓库
 * @param pinnedUsername 本次刚写入的用户名
 */
const evictExcessUsers = (store: CacheStore, pinnedUsername: string): void => {
    const userEntries = Object.entries(store.users);
    if (userEntries.length <= MAX_CACHED_USERS) {
        return;
    }
    userEntries.sort((a, b) => {
        const diff = b[1].updatedAt - a[1].updatedAt;
        if (diff !== 0) {
            return diff;
        }
        if (a[0] === pinnedUsername) {
            return -1;
        }
        if (b[0] === pinnedUsername) {
            return 1;
        }
        return 0;
    });
    store.users = Object.fromEntries(userEntries.slice(0, MAX_CACHED_USERS));
};

/**
 * 读取指定用户与命名空间在当前时区下的历史日缓存映射。
 *
 * @param username 规范化后的用户名
 * @param namespaceId 命名空间筛选键（`'all'` 或非负编号字符串）
 * @param tzOffset 当前浏览器时区偏移分钟数
 * @param storageOverride 可选 Storage 注入
 * @returns 历史自然日到编辑次数的映射（浅拷贝）
 */
const readUserNamespaceCache = (
    username: string,
    namespaceId: string,
    tzOffset: number,
    storageOverride?: Storage,
): Record<string, number> => {
    const storage = resolveStorage(storageOverride);
    const store = loadStore(storage);
    const entry = store.users[username];
    if (!entry || entry.tzOffset !== tzOffset) {
        return {};
    }
    const nsMap = entry.byNamespace[namespaceId];
    return nsMap ? { ...nsMap } : {};
};

/**
 * 将已完成的历史自然日（严格早于 `todayKey`）合并写入本地缓存，并执行过期清理与 LRU 淘汰。
 *
 * @param username 规范化后的用户名
 * @param namespaceId 命名空间筛选键
 * @param tzOffset 当前浏览器时区偏移分钟数
 * @param todayKey 当前本地今日键 `YYYY-MM-DD`
 * @param counts 本次拉取到的日期计数映射
 * @param storageOverride 可选 Storage 注入
 */
const writeUserNamespaceCache = (
    username: string,
    namespaceId: string,
    tzOffset: number,
    todayKey: string,
    counts: Record<string, number>,
    storageOverride?: Storage,
): void => {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
        return;
    }

    const store = loadStore(storage);
    const existing = store.users[username];
    const entry: UserCacheEntry =
        existing?.tzOffset === tzOffset
            ? existing
            : {
                  tzOffset,
                  updatedAt: Date.now(),
                  byNamespace: {},
              };

    const cutoffDate = addDays(todayKey, -MAX_CACHE_AGE_DAYS);
    const merged: Record<string, number> = {};

    const prevMap = entry.byNamespace[namespaceId];
    if (prevMap) {
        for (const [date, count] of Object.entries(prevMap)) {
            if (date < todayKey && date >= cutoffDate) {
                merged[date] = count;
            }
        }
    }

    for (const [date, count] of Object.entries(counts)) {
        if (date < todayKey && date >= cutoffDate) {
            merged[date] = count;
        }
    }

    entry.byNamespace[namespaceId] = merged;
    entry.updatedAt = Date.now();
    store.users[username] = entry;

    // 按最近访问时间做 LRU 淘汰，控制 localStorage 体积
    evictExcessUsers(store, username);

    saveStore(storage, store);
};

/**
 * 校验未知对象是否为结构合法的 `AllTimeCacheEntry`。
 *
 * @param raw 待校验值
 * @returns 是否为合法的全历史缓存记录
 */
const isValidAllTimeEntry = (raw: unknown): raw is AllTimeCacheEntry => {
    if (typeof raw !== 'object' || raw === null) {
        return false;
    }
    if (
        !('coveredThrough' in raw) ||
        typeof raw.coveredThrough !== 'string' ||
        !isValidDateKey(raw.coveredThrough)
    ) {
        return false;
    }
    if (
        !('firstEditDate' in raw) ||
        (raw.firstEditDate !== null &&
            (typeof raw.firstEditDate !== 'string' || !isValidDateKey(raw.firstEditDate)))
    ) {
        return false;
    }
    if (
        !('nonZeroCounts' in raw) ||
        typeof raw.nonZeroCounts !== 'object' ||
        raw.nonZeroCounts === null
    ) {
        return false;
    }
    return true;
};

/**
 * 读取指定用户与命名空间在当前时区下的全部历史稀疏缓存。
 *
 * @param username 规范化后的用户名
 * @param namespaceId 命名空间筛选键（`'all'` 或非负编号字符串）
 * @param tzOffset 当前浏览器时区偏移分钟数
 * @param storageOverride 可选 Storage 注入
 * @returns 全历史缓存快照（浅拷贝）或 `null`
 */
const readAllTimeCache = (
    username: string,
    namespaceId: string,
    tzOffset: number,
    storageOverride?: Storage,
): AllTimeCacheEntry | null => {
    const storage = resolveStorage(storageOverride);
    const store = loadStore(storage);
    const entry = store.users[username];
    if (!entry || entry.tzOffset !== tzOffset) {
        return null;
    }
    const raw = entry.allTimeByNamespace?.[namespaceId];
    if (!isValidAllTimeEntry(raw)) {
        return null;
    }
    return {
        coveredThrough: raw.coveredThrough,
        firstEditDate: raw.firstEditDate,
        nonZeroCounts: { ...raw.nonZeroCounts },
    };
};

/**
 * 将已完成的历史全量编辑计数（严格早于 `todayKey`）以稀疏格式写入本地缓存，并执行 LRU 淘汰。
 *
 * @param username 规范化后的用户名
 * @param namespaceId 命名空间筛选键
 * @param tzOffset 当前浏览器时区偏移分钟数
 * @param todayKey 当前本地今日键 `YYYY-MM-DD`
 * @param snapshot 待写入的全历史稀疏快照
 * @param storageOverride 可选 Storage 注入
 */
const writeAllTimeCache = (
    username: string,
    namespaceId: string,
    tzOffset: number,
    todayKey: string,
    snapshot: AllTimeCacheEntry,
    storageOverride?: Storage,
): void => {
    if (!isValidDateKey(snapshot.coveredThrough) || snapshot.coveredThrough >= todayKey) {
        return;
    }
    const storage = resolveStorage(storageOverride);
    if (!storage) {
        return;
    }

    const store = loadStore(storage);
    const existing = store.users[username];
    const entry: UserCacheEntry =
        existing?.tzOffset === tzOffset
            ? existing
            : {
                  tzOffset,
                  updatedAt: Date.now(),
                  byNamespace: {},
              };

    const sanitizedCounts: Record<string, number> = {};
    let sanitizedFirstDate: string | null = null;
    for (const [date, count] of Object.entries(snapshot.nonZeroCounts)) {
        if (date <= snapshot.coveredThrough && count > 0) {
            sanitizedCounts[date] = count;
            if (sanitizedFirstDate === null || date < sanitizedFirstDate) {
                sanitizedFirstDate = date;
            }
        }
    }

    entry.allTimeByNamespace ??= {};
    entry.allTimeByNamespace[namespaceId] = {
        coveredThrough: snapshot.coveredThrough,
        firstEditDate: sanitizedFirstDate,
        nonZeroCounts: sanitizedCounts,
    };
    entry.updatedAt = Date.now();
    store.users[username] = entry;

    evictExcessUsers(store, username);

    saveStore(storage, store);
};

/**
 * 对比所需日期列表与本地缓存，合并出需要向 API 请求的最小连续日期段。
 *
 * 严格早于 `todayKey` 且已在日缓存或全历史缓存覆盖范围内的日期会被跳过；今日（及未来日期）与强制刷新模式下总是重新请求。
 *
 * @param requiredDates 升序排列的全部所需本地自然日
 * @param cachedCounts 本地日缓存映射
 * @param todayKey 当前本地今日键 `YYYY-MM-DD`
 * @param forceRefresh 是否强制刷新跳过缓存
 * @param allTimeCoveredThrough 可选的全历史缓存截止自然日（严格早于 `todayKey` 时有效）
 * @returns 连续缺失区间列表与命中缓存的天数
 */
const findMissingDateRanges = (
    requiredDates: string[],
    cachedCounts: Record<string, number>,
    todayKey: string,
    forceRefresh: boolean,
    allTimeCoveredThrough: string | null = null,
): { missingRanges: DateRange[]; cachedDays: number } => {
    const missingRanges: DateRange[] = [];
    let cachedDays = 0;
    let rangeStart: string | null = null;
    let rangeEnd: string | null = null;
    const validAllTimeCutoff =
        allTimeCoveredThrough && allTimeCoveredThrough < todayKey ? allTimeCoveredThrough : null;

    for (const date of requiredDates) {
        const isHit =
            !forceRefresh &&
            date < todayKey &&
            (Object.hasOwn(cachedCounts, date) ||
                (validAllTimeCutoff !== null && date <= validAllTimeCutoff));
        if (isHit) {
            cachedDays += 1;
            if (rangeStart !== null && rangeEnd !== null) {
                missingRanges.push({ start: rangeStart, end: rangeEnd });
                rangeStart = null;
                rangeEnd = null;
            }
            continue;
        }

        rangeStart ??= date;
        rangeEnd = date;
    }

    if (rangeStart !== null && rangeEnd !== null) {
        missingRanges.push({ start: rangeStart, end: rangeEnd });
    }

    return { missingRanges, cachedDays };
};

export {
    CACHE_STORAGE_KEY,
    MAX_CACHE_AGE_DAYS,
    MAX_CACHED_USERS,
    findMissingDateRanges,
    readAllTimeCache,
    readUserNamespaceCache,
    writeAllTimeCache,
    writeUserNamespaceCache,
};
export type { AllTimeCacheEntry };
