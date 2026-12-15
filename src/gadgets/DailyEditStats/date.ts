import type {
    CalendarCell,
    CalendarGrid,
    CalendarMonthLabel,
    DailyStat,
    DateRange,
    PresetRange,
} from './types';

/** 跨年图表模式切换阈值（超过一年时热力图按年切换、柱状图按月聚合）。 */
const MULTI_YEAR_THRESHOLD_DAYS = 366;

/** 自定义起始日期的最小允许值（MediaWiki 时代之前），防止误输导致枚举过多日期卡顿。 */
const MIN_CUSTOM_DATE = '2001-01-01';

/** 中文星期简称，按 `Date#getDay()` 索引（0 为周日）。 */
const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * 将两位数字补零为定长字符串。
 *
 * @param value 非负整数
 * @returns 至少两位的数字字符串
 */
const pad2 = (value: number): string => String(value).padStart(2, '0');

/**
 * 将 `Date` 格式化为本地自然日键 `YYYY-MM-DD`。
 *
 * @param date 日期对象
 * @returns 本地自然日字符串
 */
const formatLocalDate = (date: Date): string =>
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/**
 * 获取当前浏览器本地时区的今日键 `YYYY-MM-DD`。
 *
 * @returns 今日自然日字符串
 */
const getTodayKey = (): string => formatLocalDate(new Date());

/**
 * 解析 `YYYY-MM-DD` 为本地零点 `Date`。
 *
 * @param dateKey 本地自然日字符串
 * @returns 对应本地 00:00:00 的 `Date`
 */
const parseLocalDate = (dateKey: string): Date => {
    const parts = dateKey.split('-');
    const year = Number(parts[0] ?? 1970);
    const month = Number(parts[1] ?? 1);
    const day = Number(parts[2] ?? 1);
    return new Date(year, month - 1, day, 0, 0, 0, 0);
};

/**
 * 校验字符串是否为合法且存在的 `YYYY-MM-DD` 日期。
 *
 * @param dateKey 待校验日期字符串
 * @returns 是否合法
 */
const isValidDateKey = (dateKey: string): boolean => {
    if (!DATE_KEY_PATTERN.test(dateKey)) {
        return false;
    }
    const parsed = parseLocalDate(dateKey);
    return formatLocalDate(parsed) === dateKey;
};

/**
 * 对本地自然日增减指定天数。
 *
 * @param dateKey 基准日期 `YYYY-MM-DD`
 * @param offset 偏移天数，可为负
 * @returns 偏移后的本地自然日 `YYYY-MM-DD`
 */
const addDays = (dateKey: string, offset: number): string => {
    const date = parseLocalDate(dateKey);
    date.setDate(date.getDate() + offset);
    return formatLocalDate(date);
};

/**
 * 计算两个本地自然日之间的闭区间天数（含首尾）。
 *
 * 使用 UTC 午夜差值避免夏令时切换导致的 23/25 小时取整误差。
 *
 * @param startKey 起始日期 `YYYY-MM-DD`
 * @param endKey 结束日期 `YYYY-MM-DD`
 * @returns 闭区间天数；当 `startKey > endKey` 时小于等于 0
 */
const diffDaysInclusive = (startKey: string, endKey: string): number => {
    const [sy, sm, sd] = startKey.split('-').map(Number);
    const [ey, em, ed] = endKey.split('-').map(Number);
    const startUtc = Date.UTC(sy ?? 1970, (sm ?? 1) - 1, sd ?? 1);
    const endUtc = Date.UTC(ey ?? 1970, (em ?? 1) - 1, ed ?? 1);
    return Math.round((endUtc - startUtc) / 86_400_000) + 1;
};

/**
 * 枚举闭区间 `[startKey, endKey]` 内的全部本地自然日（升序）。
 *
 * @param startKey 起始日期 `YYYY-MM-DD`
 * @param endKey 结束日期 `YYYY-MM-DD`
 * @returns 日期键数组；若 `startKey > endKey` 则为空数组
 */
const enumerateDates = (startKey: string, endKey: string): string[] => {
    const total = diffDaysInclusive(startKey, endKey);
    if (total <= 0) {
        return [];
    }
    const result: string[] = [];
    const cursor = parseLocalDate(startKey);
    for (let index = 0; index < total; index += 1) {
        result.push(formatLocalDate(cursor));
        cursor.setDate(cursor.getDate() + 1);
    }
    return result;
};

/**
 * 根据预设天数生成以今日（含）结尾的本地闭区间日期范围。
 *
 * @param days 预设天数（7 / 30 / 90 / 180 / 365）
 * @param todayKey 可选今日键，缺省取当前本地日期
 * @returns 闭区间起止日期
 */
const getPresetDateRange = (days: PresetRange, todayKey: string = getTodayKey()): DateRange => ({
    start: addDays(todayKey, -(days - 1)),
    end: todayKey,
});

/**
 * 列出闭区间 `[startKey, endKey]` 覆盖的全部日历年份（降序，最新年份在前）。
 *
 * @param startKey 起始日期 `YYYY-MM-DD`
 * @param endKey 结束日期 `YYYY-MM-DD`
 * @returns 降序排列的年份数字数组；若 `startKey > endKey` 则为空数组
 */
const listYearsDescending = (startKey: string, endKey: string): number[] => {
    if (startKey > endKey) {
        return [];
    }
    const startYear = Number(startKey.slice(0, 4));
    const endYear = Number(endKey.slice(0, 4));
    const years: number[] = [];
    for (let year = endYear; year >= startYear; year -= 1) {
        years.push(year);
    }
    return years;
};

/**
 * 获取本地自然日的星期索引（0 为周日，6 为周六）。
 *
 * @param dateKey 本地自然日 `YYYY-MM-DD`
 * @returns 0~6 的星期索引
 */
const getWeekdayIndex = (dateKey: string): number => parseLocalDate(dateKey).getDay();

/**
 * 获取本地自然日的中文星期简称（如「周二」）。
 *
 * @param dateKey 本地自然日 `YYYY-MM-DD`
 * @returns 中文星期简称
 */
const getWeekdayLabel = (dateKey: string): string =>
    WEEKDAY_LABELS[getWeekdayIndex(dateKey)] ?? '周日';

/**
 * 截取 `MM-DD` 短日期标签。
 *
 * @param dateKey 本地自然日 `YYYY-MM-DD`
 * @returns `MM-DD` 字符串
 */
const formatShortDate = (dateKey: string): string => dateKey.slice(5);

/**
 * 将本地自然日的起点（00:00:00.000）转为 UTC ISO 8601 字符串，用于 `ucend`。
 *
 * @param dateKey 本地自然日 `YYYY-MM-DD`
 * @returns UTC ISO 8601 时间戳
 */
const toLocalDayStartIso = (dateKey: string): string => parseLocalDate(dateKey).toISOString();

/**
 * 将本地自然日的终点（23:59:59.999）转为 UTC ISO 8601 字符串，用于 `ucstart`。
 *
 * @param dateKey 本地自然日 `YYYY-MM-DD`
 * @returns UTC ISO 8601 时间戳
 */
const toLocalDayEndIso = (dateKey: string): string => {
    const date = parseLocalDate(dateKey);
    date.setHours(23, 59, 59, 999);
    return date.toISOString();
};

/**
 * 将 MediaWiki API 返回的 UTC ISO 时间戳映射为浏览器本地自然日键。
 *
 * @param isoTimestamp UTC ISO 8601 时间戳
 * @returns 本地自然日 `YYYY-MM-DD`
 */
const timestampToLocalDate = (isoTimestamp: string): string =>
    formatLocalDate(new Date(isoTimestamp));

/**
 * 构建 GitHub 风格贡献日历网格（周日→周六共 7 行，按周从左到右排列）。
 *
 * @param startKey 统计起始日期 `YYYY-MM-DD`
 * @param endKey 统计结束日期 `YYYY-MM-DD`
 * @param statByDate 日期到统计数据的映射表
 * @returns 周列网格与顶部月份刻度
 */
const buildCalendarGrid = (
    startKey: string,
    endKey: string,
    statByDate: ReadonlyMap<string, DailyStat>,
): CalendarGrid => {
    if (diffDaysInclusive(startKey, endKey) <= 0) {
        return { weeks: [], monthLabels: [] };
    }

    const gridStart = addDays(startKey, -getWeekdayIndex(startKey));
    const gridEnd = addDays(endKey, 6 - getWeekdayIndex(endKey));
    const allDates = enumerateDates(gridStart, gridEnd);

    const weeks: CalendarCell[][] = [];
    for (let index = 0; index < allDates.length; index += 7) {
        const week: CalendarCell[] = [];
        for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
            const date = allDates[index + dayOffset];
            if (!date) {
                continue;
            }
            const inRange = date >= startKey && date <= endKey;
            week.push({
                date,
                inRange,
                stat: inRange ? (statByDate.get(date) ?? null) : null,
            });
        }
        weeks.push(week);
    }

    const spansMultipleYears = startKey.slice(0, 4) !== endKey.slice(0, 4);
    const monthLabels: CalendarMonthLabel[] = [];
    let lastLabeledMonth = '';

    for (let weekIndex = 0; weekIndex < weeks.length; weekIndex += 1) {
        const week = weeks[weekIndex];
        if (!week) {
            continue;
        }
        const firstDayOfMonth = week.find(cell => cell.inRange && cell.date.endsWith('-01'));
        const anchorCell =
            firstDayOfMonth ?? (weekIndex === 0 ? week.find(cell => cell.inRange) : undefined);
        if (!anchorCell) {
            continue;
        }

        const yearMonth = anchorCell.date.slice(0, 7);
        if (yearMonth === lastLabeledMonth) {
            continue;
        }

        const yearNumber = anchorCell.date.slice(0, 4);
        const monthNumber = Number(anchorCell.date.slice(5, 7));
        const label =
            spansMultipleYears && monthNumber === 1 ? `${yearNumber}/1月` : `${monthNumber}月`;
        const prevLabel = monthLabels.at(-1);
        const minGap = prevLabel?.label?.includes('/') ? 3 : 2;

        // 相邻标签列距过近时合并，避免顶部月份文字重叠
        if (prevLabel && weekIndex - prevLabel.weekIndex < minGap) {
            monthLabels[monthLabels.length - 1] = { weekIndex, label };
        } else {
            monthLabels.push({ weekIndex, label });
        }
        lastLabeledMonth = yearMonth;
    }

    return { weeks, monthLabels };
};

export {
    MIN_CUSTOM_DATE,
    MULTI_YEAR_THRESHOLD_DAYS,
    WEEKDAY_LABELS,
    addDays,
    buildCalendarGrid,
    diffDaysInclusive,
    enumerateDates,
    formatLocalDate,
    formatShortDate,
    getPresetDateRange,
    getTodayKey,
    getWeekdayIndex,
    getWeekdayLabel,
    isValidDateKey,
    listYearsDescending,
    parseLocalDate,
    timestampToLocalDate,
    toLocalDayEndIso,
    toLocalDayStartIso,
};
