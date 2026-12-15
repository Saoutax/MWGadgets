import type { FunctionalComponent } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
    buildCalendarGrid,
    getWeekdayLabel,
    listYearsDescending,
    MULTI_YEAR_THRESHOLD_DAYS,
} from '../date';
import { formatDelta, getHeatmapLevel } from '../stats';
import type { DailyStat, DateRange, HeatmapLevel } from '../types';

/** GitHub 风格贡献格子视图属性。 */
interface HeatmapViewProps {
    /** 统计日期区间。 */
    dateRange: DateRange;
    /** 按日期升序的每日统计数组。 */
    stats: DailyStat[];
    /** 区间单日最高编辑数（用于分级配色）。 */
    maxCount: number;
    /** 当前选中的联动日期。 */
    selectedDate: string | null;
    /** 点击某个日期格子时的回调。 */
    onSelectDate: (date: string) => void;
}

/** 单年统计汇总（用于多年热力图切换栏与页脚说明）。 */
interface YearSummary {
    edits: number;
    activeDays: number;
    totalDays: number;
}

const HEATMAP_LEVELS: readonly HeatmapLevel[] = [0, 1, 2, 3, 4];

/** 左侧星期刻度，仅标注周一、周三、周五，贴合 GitHub 风格。 */
const SIDE_WEEKDAY_LABELS = ['', '一', '', '三', '', '五', ''] as const;

/**
 * 构建单个日期格子的状态说明文案。
 *
 * @param stat 单日统计记录
 * @returns 人类可读的日期、编辑数与环比说明
 */
const formatCellDetail = (stat: DailyStat): string =>
    `${stat.date}（${getWeekdayLabel(stat.date)}）· ${stat.count} 次编辑 · 较前日 ${formatDelta(stat.delta)}`;

const HeatmapView: FunctionalComponent<HeatmapViewProps> = ({
    dateRange,
    stats,
    maxCount,
    selectedDate,
    onSelectDate,
}) => {
    const [hoveredStat, setHoveredStat] = useState<DailyStat | null>(null);
    const [selectedYear, setSelectedYear] = useState<number | null>(null);

    const isMultiYear = stats.length > MULTI_YEAR_THRESHOLD_DAYS;

    const years = useMemo(
        () => (isMultiYear ? listYearsDescending(dateRange.start, dateRange.end) : []),
        [dateRange.end, dateRange.start, isMultiYear],
    );

    const yearSummaryByYear = useMemo(() => {
        const map = new Map<number, YearSummary>();
        if (!isMultiYear) {
            return map;
        }
        for (const stat of stats) {
            const year = Number(stat.date.slice(0, 4));
            const existing = map.get(year) ?? { edits: 0, activeDays: 0, totalDays: 0 };
            existing.edits += stat.count;
            existing.totalDays += 1;
            if (stat.count > 0) {
                existing.activeDays += 1;
            }
            map.set(year, existing);
        }
        return map;
    }, [isMultiYear, stats]);

    useEffect(() => {
        setSelectedYear(years[0] ?? null);
        setHoveredStat(null);
    }, [dateRange.end, dateRange.start, years]);

    useEffect(() => {
        if (!isMultiYear || !selectedDate) {
            return;
        }
        const targetYear = Number(selectedDate.slice(0, 4));
        if (years.includes(targetYear)) {
            setSelectedYear(targetYear);
        }
    }, [isMultiYear, selectedDate, years]);

    const activeYear =
        selectedYear !== null && years.includes(selectedYear) ? selectedYear : (years[0] ?? null);

    const displayRange = useMemo<DateRange>(() => {
        if (!isMultiYear || activeYear === null) {
            return dateRange;
        }
        const yearStart = `${activeYear}-01-01`;
        const yearEnd = `${activeYear}-12-31`;
        return {
            start: dateRange.start > yearStart ? dateRange.start : yearStart,
            end: dateRange.end < yearEnd ? dateRange.end : yearEnd,
        };
    }, [activeYear, dateRange, isMultiYear]);

    const statByDate = useMemo(() => {
        const map = new Map<string, DailyStat>();
        for (const stat of stats) {
            map.set(stat.date, stat);
        }
        return map;
    }, [stats]);

    const grid = useMemo(
        () => buildCalendarGrid(displayRange.start, displayRange.end, statByDate),
        [displayRange.end, displayRange.start, statByDate],
    );

    const monthLabelByWeek = useMemo(() => {
        const map = new Map<number, string>();
        for (const item of grid.monthLabels) {
            map.set(item.weekIndex, item.label);
        }
        return map;
    }, [grid.monthLabels]);

    const activeStat =
        hoveredStat ?? (selectedDate ? (statByDate.get(selectedDate) ?? null) : null);
    const activeYearSummary =
        activeYear !== null ? (yearSummaryByYear.get(activeYear) ?? null) : null;

    return (
        <div class="des-heatmap">
            {isMultiYear && years.length > 0 && (
                <div class="des-heatmap-years" role="group" aria-label="选择年份">
                    {years.map(year => {
                        const info = yearSummaryByYear.get(year);
                        const active = year === activeYear;
                        const yearTitle = info
                            ? `${year} 年：${info.edits.toLocaleString()} 次编辑（活跃 ${info.activeDays} / ${info.totalDays} 天）`
                            : `${year} 年`;
                        return (
                            <button
                                key={year}
                                type="button"
                                class={`des-year-chip ${active ? 'des-year-chip--active' : ''}`}
                                aria-pressed={active}
                                title={yearTitle}
                                onClick={() => {
                                    setSelectedYear(year);
                                    setHoveredStat(null);
                                }}
                            >
                                {year}
                            </button>
                        );
                    })}
                </div>
            )}

            <div class="des-chart-readout" aria-live="polite">
                {activeStat
                    ? formatCellDetail(activeStat)
                    : '悬停或点击任意贡献格子查看当日编辑数与较前日增减'}
            </div>

            <div
                class="des-heatmap-scroller"
                tabIndex={0}
                role="region"
                aria-label="GitHub 风格贡献日历热力图"
            >
                <div class="des-heatmap-inner">
                    <div class="des-heatmap-weekdays" aria-hidden="true">
                        <div class="des-heatmap-month-spacer" />
                        {SIDE_WEEKDAY_LABELS.map((label, rowIndex) => (
                            <span key={rowIndex} class="des-heatmap-weekday-label">
                                {label}
                            </span>
                        ))}
                    </div>

                    <div class="des-heatmap-columns">
                        <div
                            class="des-heatmap-months"
                            style={{
                                gridTemplateColumns: `repeat(${grid.weeks.length}, var(--des-cell-size))`,
                            }}
                            aria-hidden="true"
                        >
                            {grid.weeks.map((_, weekIndex) => (
                                <span key={weekIndex} class="des-heatmap-month-label">
                                    {monthLabelByWeek.get(weekIndex) ?? ''}
                                </span>
                            ))}
                        </div>

                        <div
                            class="des-heatmap-grid"
                            style={{
                                gridTemplateColumns: `repeat(${grid.weeks.length}, var(--des-cell-size))`,
                            }}
                        >
                            {grid.weeks.map((week, weekIndex) => (
                                <div key={weekIndex} class="des-heatmap-week">
                                    {week.map(cell => {
                                        if (!cell.inRange || !cell.stat) {
                                            return (
                                                <span
                                                    key={cell.date}
                                                    class="des-heatmap-cell des-heatmap-cell--outside"
                                                    aria-hidden="true"
                                                />
                                            );
                                        }

                                        const stat = cell.stat;
                                        const level = getHeatmapLevel(stat.count, maxCount);
                                        const isSelected = selectedDate === stat.date;
                                        const label = formatCellDetail(stat);

                                        return (
                                            <button
                                                key={stat.date}
                                                type="button"
                                                class={`des-heatmap-cell ${isSelected ? 'des-heatmap-cell--selected' : ''}`}
                                                data-level={String(level)}
                                                title={label}
                                                aria-label={label}
                                                aria-pressed={isSelected}
                                                onMouseEnter={() => {
                                                    setHoveredStat(stat);
                                                }}
                                                onMouseLeave={() => {
                                                    setHoveredStat(null);
                                                }}
                                                onFocus={() => {
                                                    setHoveredStat(stat);
                                                }}
                                                onBlur={() => {
                                                    setHoveredStat(null);
                                                }}
                                                onClick={() => {
                                                    onSelectDate(stat.date);
                                                }}
                                            />
                                        );
                                    })}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            <div class="des-heatmap-footer">
                <span class="des-heatmap-hint">
                    {isMultiYear && activeYear !== null && activeYearSummary
                        ? `${activeYear} 年：${activeYearSummary.edits.toLocaleString()} 次编辑（活跃 ${activeYearSummary.activeDays} / ${activeYearSummary.totalDays} 天）· 总区间 ${dateRange.start} ~ ${dateRange.end}`
                        : `共 ${stats.length.toLocaleString()} 天（${dateRange.start} ~ ${dateRange.end}）`}
                </span>
                <div class="des-heatmap-legend" aria-label="贡献热力图例">
                    <span>少</span>
                    {HEATMAP_LEVELS.map(level => (
                        <span
                            key={level}
                            class="des-heatmap-swatch"
                            data-level={String(level)}
                            aria-hidden="true"
                        />
                    ))}
                    <span>多</span>
                </div>
            </div>
        </div>
    );
};

export { HeatmapView };
export type { HeatmapViewProps };
