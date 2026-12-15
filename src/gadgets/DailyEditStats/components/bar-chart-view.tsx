import type { FunctionalComponent } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { formatShortDate, getWeekdayLabel, MULTI_YEAR_THRESHOLD_DAYS } from '../date';
import { aggregateMonthlyStats, formatDelta } from '../stats';
import type { DailyStat, MonthlyStat } from '../types';

/** SVG 柱状图视图属性。 */
interface BarChartViewProps {
    /** 按日期升序排列的每日统计数组。 */
    stats: DailyStat[];
    /** 区间单日最高编辑数。 */
    maxCount: number;
    /** 当前选中的联动日期。 */
    selectedDate: string | null;
    /** 点击某根柱子时的回调。 */
    onSelectDate: (date: string) => void;
}

const CHART_HEIGHT = 210;
const PAD_TOP = 16;
const PAD_RIGHT = 12;
const PAD_BOTTOM = 28;
const MIN_PAD_LEFT = 40;
const PLOT_HEIGHT = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

/**
 * 根据区间最大值计算规整的 Y 轴上限（4 的倍数，便于均分刻度）。
 *
 * @param maxCount 区间最大编辑数
 * @returns 规整后的 Y 轴刻度上限
 */
const computeNiceMax = (maxCount: number): number => {
    if (maxCount <= 4) {
        return 4;
    }
    const rawStep = maxCount / 4;
    const magnitude = 10 ** Math.floor(Math.log10(rawStep));
    const normalized = rawStep / magnitude;
    let niceStep = 1;
    if (normalized <= 1) {
        niceStep = 1;
    } else if (normalized <= 2) {
        niceStep = 2;
    } else if (normalized <= 5) {
        niceStep = 5;
    } else {
        niceStep = 10;
    }
    return niceStep * magnitude * 4;
};

/**
 * 判断指定索引处的 X 轴标签是否应展示，避免末尾标签与前一个步进标签间距不足导致重叠。
 *
 * @param index 当前柱条索引
 * @param count 柱条总数
 * @param labelStep 标签最小步距（柱条数）
 * @returns 是否展示该柱条的 X 轴标签
 */
const shouldShowXAxisLabel = (index: number, count: number, labelStep: number): boolean =>
    index === count - 1 || (index % labelStep === 0 && count - 1 - index >= labelStep);

/**
 * 构建柱子状态说明文案。
 *
 * @param stat 单日统计记录
 * @returns 可读详情文本
 */
const formatBarDetail = (stat: DailyStat): string =>
    `${stat.date}（${getWeekdayLabel(stat.date)}）· ${stat.count.toLocaleString()} 次编辑 · 较前日 ${formatDelta(stat.delta)}`;

/**
 * 构建按月聚合柱条的状态说明文案。
 *
 * @param stat 单月聚合统计记录
 * @returns 可读详情文本
 */
const formatMonthDetail = (stat: MonthlyStat): string => {
    const deltaText = stat.delta !== null ? ` · 较上月 ${formatDelta(stat.delta)}` : '';
    return `${stat.month} · ${stat.count.toLocaleString()} 次编辑（活跃 ${stat.activeDays} / ${stat.totalDays} 天）${deltaText}`;
};

const BarChartView: FunctionalComponent<BarChartViewProps> = ({
    stats,
    maxCount,
    selectedDate,
    onSelectDate,
}) => {
    const [hoveredStat, setHoveredStat] = useState<DailyStat | null>(null);
    const [hoveredMonth, setHoveredMonth] = useState<MonthlyStat | null>(null);

    const isMonthly = stats.length > MULTI_YEAR_THRESHOLD_DAYS;

    const monthlyStats = useMemo(
        () => (isMonthly ? aggregateMonthlyStats(stats) : []),
        [isMonthly, stats],
    );

    // 点击按月聚合柱条时，定位至该月编辑数最高的一天（便于与明细表及热力图联动）。
    const representativeDateByMonth = useMemo(() => {
        const map = new Map<string, DailyStat>();
        if (!isMonthly) {
            return map;
        }
        for (const stat of stats) {
            const month = stat.date.slice(0, 7);
            const current = map.get(month);
            if (
                !current ||
                stat.count > current.count ||
                (stat.count === current.count && stat.date > current.date)
            ) {
                map.set(month, stat);
            }
        }
        return map;
    }, [isMonthly, stats]);

    const selectedStat = useMemo(
        () =>
            !isMonthly && selectedDate
                ? (stats.find(item => item.date === selectedDate) ?? null)
                : null,
        [isMonthly, selectedDate, stats],
    );

    const selectedMonthKey = isMonthly && selectedDate ? selectedDate.slice(0, 7) : null;
    const selectedMonthStat = useMemo(
        () =>
            selectedMonthKey
                ? (monthlyStats.find(item => item.month === selectedMonthKey) ?? null)
                : null,
        [monthlyStats, selectedMonthKey],
    );

    if (isMonthly) {
        const monthlyMax = monthlyStats.reduce((peak, item) => Math.max(peak, item.count), 0);
        const yMax = computeNiceMax(monthlyMax);
        const yTicks = [0, Math.round(yMax / 2), yMax];
        const padLeft = Math.max(MIN_PAD_LEFT, String(yMax).length * 7 + 14);

        const count = monthlyStats.length;
        const slotWidth = count <= 24 ? Math.max(24, Math.floor(640 / Math.max(count, 1))) : 24;
        const plotWidth = Math.max(560, count * slotWidth);
        const actualSlot = plotWidth / Math.max(count, 1);
        const padRight = Math.max(PAD_RIGHT, Math.ceil(30 - actualSlot / 2));
        const svgWidth = padLeft + plotWidth + padRight;
        const barWidth = Math.max(8, Math.min(32, actualSlot * 0.68));
        const labelStep = Math.max(1, Math.ceil(64 / actualSlot));
        const activeMonth = hoveredMonth ?? selectedMonthStat;

        return (
            <div class="des-barchart">
                <div class="des-chart-readout" aria-live="polite">
                    {activeMonth
                        ? formatMonthDetail(activeMonth)
                        : `已按月聚合展示（共 ${monthlyStats.length} 个月）· 悬停或点击柱条查看当月编辑数`}
                </div>

                <div
                    class="des-barchart-scroller"
                    tabIndex={0}
                    role="region"
                    aria-label="每月编辑数柱状图"
                >
                    <svg
                        class="des-barchart-svg"
                        width={svgWidth}
                        height={CHART_HEIGHT}
                        viewBox={`0 0 ${svgWidth} ${CHART_HEIGHT}`}
                        role="img"
                        aria-label="每月编辑次数趋势柱状图"
                    >
                        {yTicks.map(tick => {
                            const y = PAD_TOP + PLOT_HEIGHT - (tick / yMax) * PLOT_HEIGHT;
                            return (
                                <g key={tick}>
                                    <line
                                        class="des-barchart-grid"
                                        x1={padLeft}
                                        y1={y}
                                        x2={svgWidth - padRight}
                                        y2={y}
                                    />
                                    <text
                                        class="des-barchart-ylabel"
                                        x={padLeft - 8}
                                        y={y + 4}
                                        text-anchor="end"
                                    >
                                        {tick}
                                    </text>
                                </g>
                            );
                        })}

                        {monthlyStats.map((stat, index) => {
                            const xCenter = padLeft + index * actualSlot + actualSlot / 2;
                            const xBar = xCenter - barWidth / 2;
                            const rawHeight = (stat.count / yMax) * PLOT_HEIGHT;
                            const barHeight = stat.count > 0 ? Math.max(3, rawHeight) : 0;
                            const yBar = PAD_TOP + PLOT_HEIGHT - barHeight;
                            const isSelected = selectedMonthKey === stat.month;
                            const isHovered = hoveredMonth?.month === stat.month;
                            const showLabel = shouldShowXAxisLabel(index, count, labelStep);
                            const detail = formatMonthDetail(stat);
                            const handlePickMonth = (): void => {
                                const target = representativeDateByMonth.get(stat.month);
                                if (target) {
                                    onSelectDate(target.date);
                                }
                            };

                            return (
                                <g
                                    key={stat.month}
                                    class={`des-barchart-col ${isSelected ? 'des-barchart-col--selected' : ''} ${
                                        isHovered ? 'des-barchart-col--hovered' : ''
                                    }`}
                                    tabIndex={0}
                                    role="button"
                                    aria-label={detail}
                                    onMouseEnter={() => {
                                        setHoveredMonth(stat);
                                    }}
                                    onMouseLeave={() => {
                                        setHoveredMonth(null);
                                    }}
                                    onFocus={() => {
                                        setHoveredMonth(stat);
                                    }}
                                    onBlur={() => {
                                        setHoveredMonth(null);
                                    }}
                                    onClick={handlePickMonth}
                                    onKeyDown={event => {
                                        if (event.key === 'Enter' || event.key === ' ') {
                                            event.preventDefault();
                                            handlePickMonth();
                                        }
                                    }}
                                >
                                    <title>{detail}</title>
                                    <rect
                                        class="des-barchart-hit"
                                        x={padLeft + index * actualSlot}
                                        y={PAD_TOP}
                                        width={actualSlot}
                                        height={PLOT_HEIGHT}
                                    />
                                    {barHeight > 0 && (
                                        <rect
                                            class="des-barchart-bar"
                                            x={xBar}
                                            y={yBar}
                                            width={barWidth}
                                            height={barHeight}
                                            rx={2}
                                        />
                                    )}
                                    {showLabel && (
                                        <text
                                            class="des-barchart-xlabel"
                                            x={xCenter}
                                            y={CHART_HEIGHT - 8}
                                            text-anchor="middle"
                                        >
                                            {stat.month}
                                        </text>
                                    )}
                                </g>
                            );
                        })}
                    </svg>
                </div>
            </div>
        );
    }

    const activeStat = hoveredStat ?? selectedStat;
    const yMax = computeNiceMax(maxCount);
    const yTicks = [0, Math.round(yMax / 2), yMax];
    const padLeft = Math.max(MIN_PAD_LEFT, String(yMax).length * 7 + 14);

    // 短区间铺满容器，长区间（如 90/180/365 天）保证每根柱子有清晰最小步距并支持横向滚动
    const count = stats.length;
    const slotWidth = count <= 31 ? Math.max(18, Math.floor(640 / Math.max(count, 1))) : 12;
    const plotWidth = Math.max(560, count * slotWidth);
    const actualSlot = plotWidth / Math.max(count, 1);
    const padRight = Math.max(PAD_RIGHT, Math.ceil(20 - actualSlot / 2));
    const svgWidth = padLeft + plotWidth + padRight;
    const barWidth = Math.max(4, Math.min(28, actualSlot * 0.68));
    const labelStep = Math.max(1, Math.ceil(54 / actualSlot));

    return (
        <div class="des-barchart">
            <div class="des-chart-readout" aria-live="polite">
                {activeStat
                    ? formatBarDetail(activeStat)
                    : '悬停或点击柱条查看当日编辑数与较前日增减'}
            </div>

            <div
                class="des-barchart-scroller"
                tabIndex={0}
                role="region"
                aria-label="每日编辑数柱状图"
            >
                <svg
                    class="des-barchart-svg"
                    width={svgWidth}
                    height={CHART_HEIGHT}
                    viewBox={`0 0 ${svgWidth} ${CHART_HEIGHT}`}
                    role="img"
                    aria-label="每日编辑次数趋势柱状图"
                >
                    {yTicks.map(tick => {
                        const y = PAD_TOP + PLOT_HEIGHT - (tick / yMax) * PLOT_HEIGHT;
                        return (
                            <g key={tick}>
                                <line
                                    class="des-barchart-grid"
                                    x1={padLeft}
                                    y1={y}
                                    x2={svgWidth - padRight}
                                    y2={y}
                                />
                                <text
                                    class="des-barchart-ylabel"
                                    x={padLeft - 8}
                                    y={y + 4}
                                    text-anchor="end"
                                >
                                    {tick}
                                </text>
                            </g>
                        );
                    })}

                    {stats.map((stat, index) => {
                        const xCenter = padLeft + index * actualSlot + actualSlot / 2;
                        const xBar = xCenter - barWidth / 2;
                        const rawHeight = (stat.count / yMax) * PLOT_HEIGHT;
                        const barHeight = stat.count > 0 ? Math.max(3, rawHeight) : 0;
                        const yBar = PAD_TOP + PLOT_HEIGHT - barHeight;
                        const isSelected = selectedDate === stat.date;
                        const isHovered = hoveredStat?.date === stat.date;
                        const showLabel = shouldShowXAxisLabel(index, count, labelStep);
                        const detail = formatBarDetail(stat);

                        return (
                            <g
                                key={stat.date}
                                class={`des-barchart-col ${isSelected ? 'des-barchart-col--selected' : ''} ${
                                    isHovered ? 'des-barchart-col--hovered' : ''
                                }`}
                                tabIndex={0}
                                role="button"
                                aria-label={detail}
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
                                onKeyDown={event => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        onSelectDate(stat.date);
                                    }
                                }}
                            >
                                <title>{detail}</title>
                                <rect
                                    class="des-barchart-hit"
                                    x={padLeft + index * actualSlot}
                                    y={PAD_TOP}
                                    width={actualSlot}
                                    height={PLOT_HEIGHT}
                                />
                                {barHeight > 0 && (
                                    <rect
                                        class="des-barchart-bar"
                                        x={xBar}
                                        y={yBar}
                                        width={barWidth}
                                        height={barHeight}
                                        rx={2}
                                    />
                                )}
                                {showLabel && (
                                    <text
                                        class="des-barchart-xlabel"
                                        x={xCenter}
                                        y={CHART_HEIGHT - 8}
                                        text-anchor="middle"
                                    >
                                        {formatShortDate(stat.date)}
                                    </text>
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>
        </div>
    );
};

export { BarChartView };
export type { BarChartViewProps };
