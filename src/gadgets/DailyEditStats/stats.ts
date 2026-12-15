import { addDays } from './date';
import type { DailyStat, HeatmapLevel, MonthlyStat, SummaryMetrics, TableSortKey } from './types';

/**
 * 根据展示日期列表与原始计数映射（含前 1 天基准日），构建每日编辑与环比增减列表。
 *
 * @param displayDates 升序排列的展示日期数组
 * @param countByDate 日期到编辑次数的映射（需包含 `displayDates[0]` 的前一天）
 * @returns 按日期升序排列的每日统计数组
 */
const buildDailyStats = (
    displayDates: string[],
    countByDate: Record<string, number>,
): DailyStat[] =>
    displayDates.map(date => {
        const count = countByDate[date] ?? 0;
        const prevDate = addDays(date, -1);
        const prevCount = countByDate[prevDate] ?? 0;
        const delta = count - prevCount;
        const deltaRate = prevCount > 0 ? delta / prevCount : null;
        return { date, count, delta, deltaRate };
    });

/**
 * 计算概览卡片所需的汇总统计指标。
 *
 * @param stats 按日期升序排列的每日统计数组
 * @param todayKey 当前本地今日键 `YYYY-MM-DD`
 * @returns 汇总统计指标
 */
const computeSummary = (stats: DailyStat[], todayKey: string): SummaryMetrics => {
    const totalDays = stats.length;
    const latest = stats.at(-1);

    let totalEdits = 0;
    let activeDays = 0;
    let currentStreak = 0;
    let longestStreak = 0;
    let peakCount = 0;
    let peakDate: string | null = null;

    for (const stat of stats) {
        totalEdits += stat.count;
        if (stat.count > 0) {
            activeDays += 1;
            currentStreak += 1;
            if (currentStreak > longestStreak) {
                longestStreak = currentStreak;
            }
        } else {
            currentStreak = 0;
        }

        if (stat.count > peakCount) {
            peakCount = stat.count;
            peakDate = stat.date;
        }
    }

    return {
        latestDate: latest?.date ?? todayKey,
        latestIsToday: (latest?.date ?? todayKey) === todayKey,
        latestCount: latest?.count ?? 0,
        latestDelta: latest?.delta ?? 0,
        totalEdits,
        totalDays,
        activeDays,
        averageEdits: totalDays > 0 ? totalEdits / totalDays : 0,
        longestStreak,
        peakCount,
        peakDate,
    };
};

/**
 * 将单日编辑数映射到 GitHub 风格 5 级热力强度（0~4）。
 *
 * @param count 当日编辑数
 * @param maxCount 区间内单日最高编辑数
 * @returns 0~4 的热力等级
 */
const getHeatmapLevel = (count: number, maxCount: number): HeatmapLevel => {
    if (count <= 0 || maxCount <= 0) {
        return 0;
    }
    const ratio = count / maxCount;
    if (ratio <= 0.25) {
        return 1;
    }
    if (ratio <= 0.5) {
        return 2;
    }
    if (ratio <= 0.75) {
        return 3;
    }
    return 4;
};

/**
 * 格式化带正负号的环比差值（如 `+5`、`-3`、`0`）。
 *
 * @param delta 较前一日增减数
 * @returns 带符号的差值字符串
 */
const formatDelta = (delta: number): string => {
    if (delta > 0) {
        return `+${delta}`;
    }
    return String(delta);
};

/**
 * 格式化较前一日的变化率说明文案。
 *
 * @param deltaRate 变化率（前一日为 0 时为 `null`）
 * @param delta 较前一日差值
 * @returns 可读的变化率文本
 */
const formatDeltaRate = (deltaRate: number | null, delta: number): string => {
    if (deltaRate === null) {
        return delta > 0 ? '新增活跃' : '—';
    }
    const percent = Math.round(deltaRate * 100);
    if (percent > 0) {
        return `+${percent}%`;
    }
    return `${percent}%`;
};

/**
 * 按指定排序键返回排序后的每日统计副本（不修改原数组）。
 *
 * @param stats 原始每日统计数组
 * @param sortKey 排序方式
 * @returns 排序后的新数组
 */
const sortDailyStats = (stats: DailyStat[], sortKey: TableSortKey): DailyStat[] => {
    switch (sortKey) {
        case 'date-desc':
            return stats.toSorted((a, b) => b.date.localeCompare(a.date));
        case 'date-asc':
            return stats.toSorted((a, b) => a.date.localeCompare(b.date));
        case 'count-desc':
            return stats.toSorted((a, b) => b.count - a.count || b.date.localeCompare(a.date));
        case 'delta-desc':
            return stats.toSorted((a, b) => b.delta - a.delta || b.date.localeCompare(a.date));
        default: {
            const neverKey: never = sortKey;
            return neverKey;
        }
    }
};

/**
 * 将按日期升序排列的每日统计按自然月（`YYYY-MM`）聚合，供跨度超过一年的柱状图展示。
 *
 * @param stats 按日期升序排列的每日统计数组
 * @returns 按月份升序排列的月度统计数组
 */
const aggregateMonthlyStats = (stats: DailyStat[]): MonthlyStat[] => {
    const result: MonthlyStat[] = [];
    let current: MonthlyStat | null = null;

    for (const stat of stats) {
        const month = stat.date.slice(0, 7);
        if (!current || current.month !== month) {
            current = {
                month,
                count: 0,
                activeDays: 0,
                totalDays: 0,
                delta: null,
            };
            result.push(current);
        }
        current.count += stat.count;
        current.totalDays += 1;
        if (stat.count > 0) {
            current.activeDays += 1;
        }
    }

    for (let index = 1; index < result.length; index += 1) {
        const item = result[index];
        const prev = result[index - 1];
        if (item && prev) {
            item.delta = item.count - prev.count;
        }
    }

    return result;
};

export {
    aggregateMonthlyStats,
    buildDailyStats,
    computeSummary,
    formatDelta,
    formatDeltaRate,
    getHeatmapLevel,
    sortDailyStats,
};
