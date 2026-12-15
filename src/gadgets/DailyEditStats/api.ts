import type { ApiQueryResponse } from 'types-mediawiki-response';
import { api } from '@/shared/api';
import {
    findMissingDateRanges,
    MAX_CACHE_AGE_DAYS,
    readAllTimeCache,
    readUserNamespaceCache,
    writeAllTimeCache,
    writeUserNamespaceCache,
} from './cache';
import {
    addDays,
    diffDaysInclusive,
    enumerateDates,
    timestampToLocalDate,
    toLocalDayEndIso,
    toLocalDayStartIso,
} from './date';
import type { DateRange, FetchProgress, NamespaceOption } from './types';

/** 拉取每日编辑计数所需的参数。 */
interface FetchDailyCountsOptions {
    /** 已规范化的目标用户名。 */
    username: string;
    /** 命名空间筛选键（`'all'` 或非负编号字符串）。 */
    namespaceId: string;
    /** 展示区间起始日期 `YYYY-MM-DD`。 */
    startDate: string;
    /** 展示区间结束日期 `YYYY-MM-DD`。 */
    endDate: string;
    /** 本地今日键 `YYYY-MM-DD`。 */
    todayKey: string;
    /** 是否跳过本地缓存强制拉取。 */
    forceRefresh: boolean;
    /** 用于取消请求的中止信号。 */
    signal: AbortSignal;
    /** 每页拉取完成后的进度回调。 */
    onProgress?: (progress: FetchProgress) => void;
}

/** 拉取每日编辑计数的返回结果。 */
interface FetchDailyCountsResult {
    /** 覆盖 `[startDate - 1, endDate]` 的日期到编辑次数映射。 */
    counts: Record<string, number>;
    /** 本次实际从 API 拉取的贡献总条数。 */
    fetchedEdits: number;
    /** 本次发出的分页请求总次数。 */
    requestCount: number;
    /** 本次命中本地缓存的历史天数。 */
    cachedDays: number;
}

/** 拉取全部历史每日编辑计数所需的参数。 */
interface FetchAllTimeCountsOptions {
    /** 已规范化的目标用户名。 */
    username: string;
    /** 命名空间筛选键（`'all'` 或非负编号字符串）。 */
    namespaceId: string;
    /** 本地今日键 `YYYY-MM-DD`。 */
    todayKey: string;
    /** 是否跳过本地缓存强制全量拉取。 */
    forceRefresh: boolean;
    /** 用于取消请求的中止信号。 */
    signal: AbortSignal;
    /** 每页拉取完成后的进度回调。 */
    onProgress?: (progress: FetchProgress) => void;
}

/** 拉取全部历史每日编辑计数的返回结果。 */
interface FetchAllTimeCountsResult extends FetchDailyCountsResult {
    /** 根据最早一条贡献确定的闭区间日期范围；无贡献时为 `[todayKey, todayKey]`。 */
    resolvedRange: DateRange;
}

/**
 * 构造统一的取消错误，便于调用方区分用户取消与真实网络故障。
 *
 * @returns `name === 'AbortError'` 的错误对象
 */
const createAbortError = (): Error => {
    const error = new Error('请求已取消');
    error.name = 'AbortError';
    return error;
};

/**
 * 判断错误是否为请求中止错误。
 *
 * @param error 捕获到的未知错误
 * @returns 是否为取消错误
 */
const isAbortError = (error: unknown): boolean =>
    error instanceof Error && error.name === 'AbortError';

/**
 * 发送支持 `AbortSignal` 的 MediaWiki GET 请求。
 *
 * @param params MediaWiki Action API 查询参数
 * @param signal 取消信号
 * @returns 类型化的 API 响应对象
 */
const abortableGet = async <T>(
    params: Parameters<typeof api.get>[0],
    signal: AbortSignal,
): Promise<T> => {
    if (signal.aborted) {
        throw createAbortError();
    }

    const request = api.get<T>(params);
    const onAbort = (): void => {
        request.abort();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
        const response = await request;
        if (signal.aborted) {
            throw createAbortError();
        }
        return response;
    } catch (error: unknown) {
        if (signal.aborted) {
            throw createAbortError();
        }
        throw error;
    } finally {
        signal.removeEventListener('abort', onAbort);
    }
};

/**
 * 校验并规范化目标用户名。
 *
 * 当输入与当前登录用户名完全一致时直接返回，免发一次校验请求。
 *
 * @param rawName 用户输入的原始用户名
 * @param currentUser 当前登录用户名
 * @param signal 取消信号
 * @returns MediaWiki 规范化后的用户名
 */
const resolveUsername = async (
    rawName: string,
    currentUser: string,
    signal: AbortSignal,
): Promise<string> => {
    const trimmed = rawName.trim();
    if (!trimmed) {
        throw new Error('请输入要查询的用户名。');
    }
    if (trimmed.includes('|')) {
        throw new Error('每次只能查询一个用户，请移除竖线（|）。');
    }
    if (trimmed === currentUser) {
        return currentUser;
    }

    const response = await abortableGet<ApiQueryResponse>(
        {
            action: 'query',
            list: 'users',
            ususers: trimmed,
        },
        signal,
    );

    const user = response.query.users?.[0];
    // 求闻对格式非法的用户名返回 invalid，类型包只声明了 missing。
    if (user && 'invalid' in user && user.invalid) {
        throw new Error(`用户名「${trimmed}」格式无效，请检查后重新输入。`);
    }
    if (!user || user.missing || !user.name) {
        throw new Error(`未找到用户「${trimmed}」，请检查用户名拼写。`);
    }
    return user.name;
};

/**
 * 读取当前站点所有非负命名空间选项，供筛选下拉框使用。
 *
 * @returns 命名空间选项数组（首项为「全部命名空间」）
 */
const getNamespaceOptions = (): NamespaceOption[] => {
    const formatted = mw.config.get('wgFormattedNamespaces') ?? {};
    const options: NamespaceOption[] = [{ id: 'all', label: '全部命名空间' }];

    const numericEntries = Object.entries(formatted)
        .map(([id, name]) => ({ numericId: Number(id), id, name }))
        .filter(entry => Number.isInteger(entry.numericId) && entry.numericId >= 0)
        .toSorted((a, b) => a.numericId - b.numericId);

    for (const entry of numericEntries) {
        const label =
            entry.numericId === 0 ? '主命名空间 (条目)' : entry.name || `命名空间 ${entry.id}`;
        options.push({ id: entry.id, label });
    }

    return options;
};

/**
 * 结合本地历史缓存与 `list=usercontribs` 分页接口，拉取 `[startDate - 1, endDate]` 的每日编辑次数。
 *
 * 多取 `startDate - 1` 作为基准日，以保证展示区间的首日也能计算准确的较前日增减。
 *
 * @param options 查询与进度回调选项
 * @returns 每日计数映射与请求统计
 */
const fetchDailyCounts = async (
    options: FetchDailyCountsOptions,
): Promise<FetchDailyCountsResult> => {
    const {
        username,
        namespaceId,
        startDate,
        endDate,
        todayKey,
        forceRefresh,
        signal,
        onProgress,
    } = options;

    const baselineDate = addDays(startDate, -1);
    const requiredDates = enumerateDates(baselineDate, endDate);
    const tzOffset = new Date().getTimezoneOffset();

    const cachedCounts = readUserNamespaceCache(username, namespaceId, tzOffset);
    const rawAllTimeCache = forceRefresh ? null : readAllTimeCache(username, namespaceId, tzOffset);
    const validAllTime =
        rawAllTimeCache && rawAllTimeCache.coveredThrough < todayKey ? rawAllTimeCache : null;
    const { missingRanges, cachedDays } = findMissingDateRanges(
        requiredDates,
        cachedCounts,
        todayKey,
        forceRefresh,
        validAllTime?.coveredThrough ?? null,
    );

    const counts: Record<string, number> = {};
    for (const date of requiredDates) {
        if (!forceRefresh && date < todayKey) {
            if (Object.hasOwn(cachedCounts, date)) {
                counts[date] = cachedCounts[date] ?? 0;
                continue;
            }
            if (validAllTime && date <= validAllTime.coveredThrough) {
                counts[date] = validAllTime.nonZeroCounts[date] ?? 0;
                continue;
            }
        }
        counts[date] = 0;
    }

    let fetchedEdits = 0;
    let requestCount = 0;

    onProgress?.({ fetchedEdits, requestCount, cachedDays });

    const fetchedHistoryCounts: Record<string, number> = {};

    for (const range of missingRanges) {
        const rangeDates = enumerateDates(range.start, range.end);
        for (const date of rangeDates) {
            counts[date] = 0;
            if (date < todayKey) {
                fetchedHistoryCounts[date] = 0;
            }
        }

        let uccontinue: string | undefined;

        do {
            const params: Record<string, string> = {
                action: 'query',
                list: 'usercontribs',
                ucuser: username,
                ucprop: 'timestamp',
                uclimit: 'max',
                // ucdir=older 要求 ucstart（较新）>= ucend（较旧）
                ucdir: 'older',
                ucstart: toLocalDayEndIso(range.end),
                ucend: toLocalDayStartIso(range.start),
            };
            if (namespaceId !== 'all') {
                params.ucnamespace = namespaceId;
            }
            if (uccontinue) {
                params.uccontinue = uccontinue;
            }

            const response = await abortableGet<ApiQueryResponse>(params, signal);
            requestCount += 1;

            const contribs = response.query.usercontribs ?? [];
            fetchedEdits += contribs.length;

            for (const contrib of contribs) {
                if (!contrib.timestamp) {
                    continue;
                }
                const localDate = timestampToLocalDate(contrib.timestamp);
                if (localDate < range.start || localDate > range.end) {
                    continue;
                }
                counts[localDate] = (counts[localDate] ?? 0) + 1;
                if (localDate < todayKey) {
                    fetchedHistoryCounts[localDate] = (fetchedHistoryCounts[localDate] ?? 0) + 1;
                }
            }

            onProgress?.({ fetchedEdits, requestCount, cachedDays });
            uccontinue = response.continue?.uccontinue;
        } while (uccontinue);
    }

    if (Object.keys(fetchedHistoryCounts).length > 0) {
        writeUserNamespaceCache(username, namespaceId, tzOffset, todayKey, fetchedHistoryCounts);
    }

    return {
        counts,
        fetchedEdits,
        requestCount,
        cachedDays,
    };
};

/**
 * 拉取目标用户在指定命名空间下的全部历史编辑（无视时间范围），并结合稀疏本地缓存做增量更新。
 *
 * 首次拉取或强制刷新时不设 `ucend`，分页遍历全部贡献；后续查询仅增量拉取上次归档日次日至今日的新贡献。
 *
 * @param options 查询与进度回调选项
 * @returns 稀疏每日计数映射、实际起止日期与请求统计
 */
const fetchAllTimeCounts = async (
    options: FetchAllTimeCountsOptions,
): Promise<FetchAllTimeCountsResult> => {
    const { username, namespaceId, todayKey, forceRefresh, signal, onProgress } = options;
    const tzOffset = new Date().getTimezoneOffset();

    const rawAllTimeCache = forceRefresh ? null : readAllTimeCache(username, namespaceId, tzOffset);
    const validCache =
        rawAllTimeCache && rawAllTimeCache.coveredThrough < todayKey ? rawAllTimeCache : null;

    const counts: Record<string, number> = validCache ? { ...validCache.nonZeroCounts } : {};
    const historyNonZero: Record<string, number> = validCache
        ? { ...validCache.nonZeroCounts }
        : {};
    let earliestDate: string | null = validCache?.firstEditDate ?? null;
    let earliestHistoryDate: string | null = validCache?.firstEditDate ?? null;

    const cachedDays = validCache?.firstEditDate
        ? diffDaysInclusive(validCache.firstEditDate, validCache.coveredThrough)
        : 0;
    const fetchStartDate = validCache ? addDays(validCache.coveredThrough, 1) : null;

    let fetchedEdits = 0;
    let requestCount = 0;

    onProgress?.({ fetchedEdits, requestCount, cachedDays });

    let uccontinue: string | undefined;

    do {
        const params: Record<string, string> = {
            action: 'query',
            list: 'usercontribs',
            ucuser: username,
            ucprop: 'timestamp',
            uclimit: 'max',
            ucdir: 'older',
            ucstart: toLocalDayEndIso(todayKey),
        };
        if (fetchStartDate) {
            params.ucend = toLocalDayStartIso(fetchStartDate);
        }
        if (namespaceId !== 'all') {
            params.ucnamespace = namespaceId;
        }
        if (uccontinue) {
            params.uccontinue = uccontinue;
        }

        const response = await abortableGet<ApiQueryResponse>(params, signal);
        requestCount += 1;

        const contribs = response.query.usercontribs ?? [];
        fetchedEdits += contribs.length;

        for (const contrib of contribs) {
            if (!contrib.timestamp) {
                continue;
            }
            const localDate = timestampToLocalDate(contrib.timestamp);
            if (localDate > todayKey) {
                continue;
            }
            if (fetchStartDate && localDate < fetchStartDate) {
                continue;
            }
            counts[localDate] = (counts[localDate] ?? 0) + 1;
            if (earliestDate === null || localDate < earliestDate) {
                earliestDate = localDate;
            }
            if (localDate < todayKey) {
                historyNonZero[localDate] = (historyNonZero[localDate] ?? 0) + 1;
                if (earliestHistoryDate === null || localDate < earliestHistoryDate) {
                    earliestHistoryDate = localDate;
                }
            }
        }

        onProgress?.({ fetchedEdits, requestCount, cachedDays });
        uccontinue = response.continue?.uccontinue;
    } while (uccontinue);

    const yesterdayKey = addDays(todayKey, -1);
    if (!validCache || validCache.coveredThrough < yesterdayKey) {
        writeAllTimeCache(username, namespaceId, tzOffset, todayKey, {
            coveredThrough: yesterdayKey,
            firstEditDate: earliestHistoryDate,
            nonZeroCounts: historyNonZero,
        });

        // 同步近 MAX_CACHE_AGE_DAYS 天至日缓存，避免后续切回近 30 天/近一年重复请求
        const recentStart = addDays(todayKey, -MAX_CACHE_AGE_DAYS);
        const recentHistoryCounts: Record<string, number> = {};
        for (const date of enumerateDates(recentStart, yesterdayKey)) {
            recentHistoryCounts[date] = historyNonZero[date] ?? 0;
        }
        writeUserNamespaceCache(username, namespaceId, tzOffset, todayKey, recentHistoryCounts);
    }

    const resolvedRange: DateRange = {
        start: earliestDate ?? todayKey,
        end: todayKey,
    };

    return {
        counts,
        resolvedRange,
        fetchedEdits,
        requestCount,
        cachedDays,
    };
};

export { fetchAllTimeCounts, fetchDailyCounts, getNamespaceOptions, isAbortError, resolveUsername };
export type {
    FetchAllTimeCountsOptions,
    FetchAllTimeCountsResult,
    FetchDailyCountsOptions,
    FetchDailyCountsResult,
};
