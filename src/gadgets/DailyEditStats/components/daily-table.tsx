import type { FunctionalComponent, TargetedEvent } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getWeekdayLabel } from '../date';
import { formatDelta, formatDeltaRate, sortDailyStats } from '../stats';
import type { DailyStat, TableSortKey } from '../types';

/** 每日明细表格属性。 */
interface DailyTableProps {
    /** 每日统计记录（按日期升序）。 */
    stats: DailyStat[];
    /** 区间单日最高编辑数（用于行内占比条）。 */
    maxCount: number;
    /** 当前选中的联动日期。 */
    selectedDate: string | null;
    /** 点击某行时选中该日期。 */
    onSelectDate: (date: string) => void;
}

/**
 * 根据差值符号返回语义修饰类后缀。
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

const isTableSortKey = (value: string): value is TableSortKey =>
    value === 'date-desc' ||
    value === 'date-asc' ||
    value === 'count-desc' ||
    value === 'delta-desc';

/** 超过此行数时启用渐进分页渲染，避免跨多年全量渲染大量 DOM 节点。 */
const PAGINATION_THRESHOLD = 400;

/** 渐进分页模式下的初始与增量渲染行数。 */
const PAGE_SIZE = 200;

const DailyTable: FunctionalComponent<DailyTableProps> = ({
    stats,
    maxCount,
    selectedDate,
    onSelectDate,
}) => {
    const [sortKey, setSortKey] = useState<TableSortKey>('date-desc');
    const [activeOnly, setActiveOnly] = useState<boolean>(false);
    const [displayLimit, setDisplayLimit] = useState<number>(PAGE_SIZE);
    const wrapperRef = useRef<HTMLDivElement>(null);

    const visibleRows = useMemo(() => {
        const filtered = activeOnly ? stats.filter(item => item.count > 0) : stats;
        return sortDailyStats(filtered, sortKey);
    }, [activeOnly, sortKey, stats]);

    useEffect(() => {
        setDisplayLimit(PAGE_SIZE);
    }, [activeOnly, sortKey, stats]);

    useEffect(() => {
        if (!selectedDate || visibleRows.length <= PAGINATION_THRESHOLD) {
            return;
        }
        const targetIndex = visibleRows.findIndex(item => item.date === selectedDate);
        if (targetIndex >= displayLimit) {
            setDisplayLimit(Math.min(visibleRows.length, targetIndex + 50));
        }
    }, [displayLimit, selectedDate, visibleRows]);

    const renderedRows = useMemo(
        () =>
            visibleRows.length > PAGINATION_THRESHOLD && displayLimit < visibleRows.length
                ? visibleRows.slice(0, displayLimit)
                : visibleRows,
        [displayLimit, visibleRows],
    );
    const hasMore = renderedRows.length < visibleRows.length;

    useEffect(() => {
        if (!selectedDate || !wrapperRef.current) {
            return;
        }
        const row = wrapperRef.current.querySelector<HTMLTableRowElement>(
            `tr[data-date="${selectedDate}"]`,
        );
        if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [displayLimit, selectedDate]);

    const handleSortChange = (event: TargetedEvent<HTMLSelectElement>): void => {
        const { value } = event.currentTarget;
        if (isTableSortKey(value)) {
            setSortKey(value);
        }
    };

    return (
        <section class="des-table-section" aria-labelledby="des-table-heading">
            <div class="des-table-toolbar">
                <h2 id="des-table-heading" class="des-section-title">
                    每日明细
                    <span class="des-table-count">
                        （显示 {visibleRows.length.toLocaleString()} /{' '}
                        {stats.length.toLocaleString()} 天）
                    </span>
                </h2>

                <div class="des-table-controls">
                    <label class="des-checkbox-label">
                        <input
                            type="checkbox"
                            checked={activeOnly}
                            onChange={event => {
                                setActiveOnly(event.currentTarget.checked);
                            }}
                        />
                        <span>仅看有编辑的日期</span>
                    </label>

                    <label class="des-sort-label">
                        <span class="des-sr-only">排序方式</span>
                        <select
                            class="des-select des-select--compact"
                            value={sortKey}
                            onChange={handleSortChange}
                        >
                            <option value="date-desc">日期：新 → 旧</option>
                            <option value="date-asc">日期：旧 → 新</option>
                            <option value="count-desc">编辑数：高 → 低</option>
                            <option value="delta-desc">较前日增幅：高 → 低</option>
                        </select>
                    </label>
                </div>
            </div>

            <div
                ref={wrapperRef}
                tabIndex={0}
                role="region"
                aria-labelledby="des-table-heading"
                class="des-table-wrap"
            >
                <table class="des-table">
                    <caption class="des-sr-only">每日编辑次数与较前日增减明细表</caption>
                    <thead>
                        <tr>
                            <th scope="col">日期</th>
                            <th scope="col">编辑数</th>
                            <th scope="col">较前日增减</th>
                            <th scope="col">环比变化</th>
                        </tr>
                    </thead>
                    <tbody>
                        {renderedRows.length === 0 ? (
                            <tr>
                                <td colSpan={4} class="des-table-empty">
                                    该条件下暂无编辑记录
                                </td>
                            </tr>
                        ) : (
                            renderedRows.map(stat => {
                                const tone = getDeltaTone(stat.delta);
                                const isSelected = selectedDate === stat.date;
                                const ratioWidth =
                                    maxCount > 0 && stat.count > 0
                                        ? Math.max(4, Math.round((stat.count / maxCount) * 100))
                                        : 0;

                                return (
                                    <tr
                                        key={stat.date}
                                        data-date={stat.date}
                                        class={`des-table-row ${isSelected ? 'des-table-row--selected' : ''}`}
                                        onClick={() => {
                                            onSelectDate(stat.date);
                                        }}
                                    >
                                        <th scope="row" class="des-cell-date">
                                            <span>{stat.date}</span>
                                            <span class="des-cell-weekday">
                                                {getWeekdayLabel(stat.date)}
                                            </span>
                                        </th>
                                        <td class="des-cell-count">
                                            <div class="des-count-bar-wrap">
                                                <span class="des-count-num">
                                                    {stat.count.toLocaleString()}
                                                </span>
                                                <span class="des-inline-bar" aria-hidden="true">
                                                    <span
                                                        class="des-inline-bar-fill"
                                                        style={{ width: `${ratioWidth}%` }}
                                                    />
                                                </span>
                                            </div>
                                        </td>
                                        <td class="des-cell-delta">
                                            <span
                                                class={`des-delta-badge des-delta-badge--${tone}`}
                                            >
                                                {formatDelta(stat.delta)}
                                            </span>
                                        </td>
                                        <td class="des-cell-rate">
                                            {formatDeltaRate(stat.deltaRate, stat.delta)}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {hasMore && (
                <div class="des-table-more">
                    <span class="des-table-more-hint">
                        已渲染 {renderedRows.length.toLocaleString()} /{' '}
                        {visibleRows.length.toLocaleString()} 天
                    </span>
                    <div class="des-table-more-actions">
                        <button
                            type="button"
                            class="des-btn des-btn--subtle"
                            onClick={() => {
                                setDisplayLimit(prev =>
                                    Math.min(visibleRows.length, prev + PAGE_SIZE),
                                );
                            }}
                        >
                            再加载 {Math.min(PAGE_SIZE, visibleRows.length - renderedRows.length)}{' '}
                            天
                        </button>
                        <button
                            type="button"
                            class="des-btn des-btn--subtle"
                            onClick={() => {
                                setDisplayLimit(visibleRows.length);
                            }}
                        >
                            展开全部
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
};

export { DailyTable };
export type { DailyTableProps };
