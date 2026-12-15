import type { FunctionalComponent } from 'preact';
import { formatShortDate } from '../date';
import { formatDelta } from '../stats';
import type { SummaryMetrics } from '../types';

/** 概览卡片属性。 */
interface SummaryCardsProps {
    /** 汇总统计指标。 */
    summary: SummaryMetrics;
    /** 当前是否为「全部历史（无视时间）」模式。 */
    isAllTime?: boolean;
    /** 点击单日最高卡片时联动定位至该日期。 */
    onSelectDate: (date: string) => void;
}

/**
 * 根据差值符号返回语义样式类后缀。
 *
 * @param delta 较前一日增减数
 * @returns 样式修饰符
 */
const getDeltaTone = (delta: number): 'up' | 'down' | 'flat' => {
    if (delta > 0) {
        return 'up';
    }
    if (delta < 0) {
        return 'down';
    }
    return 'flat';
};

const SummaryCards: FunctionalComponent<SummaryCardsProps> = ({
    summary,
    isAllTime = false,
    onSelectDate,
}) => {
    const latestTitle = summary.latestIsToday
        ? '今日编辑数'
        : `末日编辑数 (${formatShortDate(summary.latestDate)})`;
    const totalTitle = isAllTime ? '总编辑数' : '区间总编辑数';
    const comparePrefix = summary.latestIsToday ? '较昨日' : '较前日';
    const deltaTone = getDeltaTone(summary.latestDelta);
    const deltaArrow = summary.latestDelta > 0 ? ' ↑' : summary.latestDelta < 0 ? ' ↓' : '';

    return (
        <section class="des-summary-grid" aria-label="统计概览">
            <div class="des-card">
                <div class="des-card-label">{latestTitle}</div>
                <div class="des-card-value">{summary.latestCount.toLocaleString()}</div>
                <div class="des-card-sub">
                    <span>{comparePrefix}</span>
                    <span class={`des-delta-badge des-delta-badge--${deltaTone}`}>
                        {formatDelta(summary.latestDelta)}
                        {deltaArrow}
                    </span>
                </div>
            </div>

            <div class="des-card">
                <div class="des-card-label">{totalTitle}</div>
                <div class="des-card-value">{summary.totalEdits.toLocaleString()}</div>
                <div class="des-card-sub">
                    {isAllTime && summary.totalEdits === 0
                        ? '暂无编辑记录'
                        : `活跃 ${summary.activeDays.toLocaleString()} / ${summary.totalDays.toLocaleString()} 天`}
                </div>
            </div>

            <div class="des-card">
                <div class="des-card-label">日均编辑数</div>
                <div class="des-card-value">{summary.averageEdits.toFixed(1)}</div>
                <div class="des-card-sub">最长连续 {summary.longestStreak.toLocaleString()} 天</div>
            </div>

            <div class="des-card">
                <div class="des-card-label">单日最高</div>
                <div class="des-card-value">{summary.peakCount.toLocaleString()}</div>
                <div class="des-card-sub">
                    {summary.peakDate ? (
                        <button
                            type="button"
                            class="des-link-btn"
                            onClick={() => {
                                if (summary.peakDate) {
                                    onSelectDate(summary.peakDate);
                                }
                            }}
                        >
                            {summary.peakDate}
                        </button>
                    ) : (
                        <span>暂无编辑</span>
                    )}
                </div>
            </div>
        </section>
    );
};

export { SummaryCards };
export type { SummaryCardsProps };
