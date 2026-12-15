import type { FunctionalComponent } from 'preact';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
    fetchAllTimeCounts,
    fetchDailyCounts,
    getNamespaceOptions,
    isAbortError,
    resolveUsername,
} from '../api';
import { enumerateDates, getPresetDateRange, getTodayKey } from '../date';
import { buildDailyStats, computeSummary } from '../stats';
import type {
    ChartViewMode,
    DailyStat,
    DateRange,
    FetchProgress,
    PresetRange,
    RangeSelection,
} from '../types';
import { BarChartView } from './bar-chart-view';
import { DailyTable } from './daily-table';
import { FilterBar } from './filter-bar';
import { HeatmapView } from './heatmap-view';
import { SummaryCards } from './summary-cards';

/** 统计主弹窗组件属性。 */
interface StatsDialogProps {
    /** 当前登录用户名。 */
    currentUser: string;
    /** 当前页面关联用户（如用户页或贡献页的目标用户）；无关联时为 `null`。 */
    relevantUser: string | null;
    /** 每次点击工具栏入口递增的信号，用于触发打开弹窗。 */
    openSignal: number;
}

/** 查询请求参数快照。 */
interface QueryTarget {
    username: string;
    namespaceId: string;
    rangeSelection: RangeSelection;
    dateRange: DateRange;
    forceRefresh: boolean;
    todayKey: string;
}

/** 查询成功后一起提交，取消时也一起恢复。 */
interface QueryResult {
    query: QueryTarget;
    stats: DailyStat[];
    meta: FetchProgress;
}

/**
 * 格式化报错提示文本。
 *
 * @param error 捕获到的未知错误
 * @returns 可展示给用户的错误说明
 */
const formatErrorMessage = (error: unknown): string => {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    if (typeof error === 'string' && error) {
        return `请求失败（${error}），请稍后重试。`;
    }
    return '拉取贡献数据时发生未知错误，请稍后重试。';
};

/**
 * 判断点击事件是否落在原生 `<dialog>` 内容盒之外（用于不支持 `closedby` 的浏览器兜底）。
 *
 * @param event 指针事件
 * @param dialog 对话框元素
 * @returns 是否位于内容区域之外
 */
const isOutsideDialog = (event: PointerEvent, dialog: HTMLDialogElement): boolean => {
    const rect = dialog.getBoundingClientRect();
    return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
    );
};

const StatsDialog: FunctionalComponent<StatsDialogProps> = ({
    currentUser,
    relevantUser,
    openSignal,
}) => {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const chartRef = useRef<HTMLElement>(null);
    const chartSizeRef = useRef<DOMRect | null>(null);
    const lastOpenSignalRef = useRef(0);
    const abortRef = useRef<AbortController | null>(null);
    const [namespaceOptions] = useState(() => getNamespaceOptions());
    const [initialQuery] = useState<QueryTarget>(() => {
        const todayKey = getTodayKey();
        return {
            username: currentUser,
            namespaceId: 'all',
            rangeSelection: 30,
            dateRange: getPresetDateRange(30, todayKey),
            forceRefresh: false,
            todayKey,
        };
    });
    const [request, setRequest] = useState<QueryTarget | null>(null);
    const [result, setResult] = useState<QueryResult | null>(null);
    const [preferredView, setPreferredView] = useState<ChartViewMode | null>(null);
    const [selectedDate, setSelectedDate] = useState<string | null>(null);
    const [progress, setProgress] = useState<FetchProgress | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const query = request ?? result?.query ?? initialQuery;
    const loading = request !== null && !errorMessage;
    const resolvedUser = result?.query.username ?? currentUser;
    // 同一用户更新筛选时原位保留布局，换人或报错时不展示旧数据。
    const showResult = !!result && !errorMessage && query.username === resolvedUser;
    const stats = result?.stats ?? [];
    const lastMeta = result?.meta;
    const viewMode = preferredView ?? (stats.length <= 30 ? 'bar' : 'heatmap');
    const summary = useMemo(
        () => result && computeSummary(result.stats, result.query.todayKey),
        [result],
    );

    // 只在图表内容变化时过渡到新高度，避免明细表随两种图表的高度差突然跳动。
    useLayoutEffect(() => {
        const chart = chartRef.current;
        const previous = chartSizeRef.current;
        const next = showResult && chart ? chart.getBoundingClientRect() : null;
        chartSizeRef.current = next;
        if (
            !chart ||
            !previous ||
            !next ||
            previous.width !== next.width ||
            previous.height === next.height ||
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
            return undefined;
        }
        const animation = chart.animate(
            [{ height: `${previous.height}px` }, { height: `${next.height}px` }],
            {
                duration: 180,
                easing: 'ease-out',
            },
        );
        return () => animation.cancel();
    }, [result, showResult, viewMode]);

    const contributionsUrl = useMemo(() => {
        if (typeof mw !== 'undefined' && typeof mw.util?.getUrl === 'function') {
            return mw.util.getUrl(`Special:Contributions/${resolvedUser}`);
        }
        return `#`;
    }, [resolvedUser]);

    const handleCancelFetch = useCallback((): void => {
        abortRef.current?.abort();
        setRequest(null);
        setErrorMessage(null);
    }, []);

    // 设置原生 closedby="any" 轻关闭及不支持浏览器（如 Safari）的坐标点击兜底
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) {
            return undefined;
        }

        dialog.setAttribute('closedby', 'any');

        const handleClose = (): void => {
            handleCancelFetch();
            dialog.returnValue = '';
        };
        dialog.addEventListener('close', handleClose);

        if ('closedBy' in HTMLDialogElement.prototype) {
            return () => {
                dialog.removeEventListener('close', handleClose);
            };
        }

        let pressedOutside = false;
        const handlePointerDown = (event: PointerEvent): void => {
            pressedOutside = isOutsideDialog(event, dialog);
        };
        const handlePointerUp = (event: PointerEvent): void => {
            if (pressedOutside && isOutsideDialog(event, dialog)) {
                dialog.close();
            }
            pressedOutside = false;
        };

        dialog.addEventListener('pointerdown', handlePointerDown);
        dialog.addEventListener('pointerup', handlePointerUp);

        return () => {
            dialog.removeEventListener('close', handleClose);
            dialog.removeEventListener('pointerdown', handlePointerDown);
            dialog.removeEventListener('pointerup', handlePointerUp);
        };
    }, [handleCancelFetch]);

    const submitQuery = useCallback(
        (changes: Partial<QueryTarget> = {}): void => {
            const next = { ...query, todayKey: getTodayKey(), forceRefresh: false, ...changes };
            if (typeof next.rangeSelection === 'number') {
                next.dateRange = getPresetDateRange(next.rangeSelection, next.todayKey);
            }
            setErrorMessage(null);
            setProgress(null);
            setRequest(next);
        },
        [query],
    );

    const handleSubmitUsername = (username: string): void => submitQuery({ username });
    const handleChangeNamespace = (namespaceId: string): void => submitQuery({ namespaceId });
    const handleSelectPreset = (rangeSelection: PresetRange): void =>
        submitQuery({ rangeSelection });
    const handleSelectAllTime = (): void => submitQuery({ rangeSelection: 'all' });
    const handleApplyCustomRange = (dateRange: DateRange): void =>
        submitQuery({ rangeSelection: 'custom', dateRange });
    const handleForceRefresh = (): void => submitQuery({ forceRefresh: true });

    // 每次点击工具栏入口时打开原生模态弹窗，并同步最新本地日期
    useEffect(() => {
        if (openSignal <= lastOpenSignalRef.current) {
            return;
        }
        const dialog = dialogRef.current;
        if (!dialog || dialog.open) {
            return;
        }
        lastOpenSignalRef.current = openSignal;
        dialog.showModal();
        submitQuery();
    }, [openSignal, submitQuery]);

    // 执行查询与分页拉取
    useEffect(() => {
        if (!request) {
            return undefined;
        }

        const controller = new AbortController();
        abortRef.current = controller;

        const run = async (): Promise<void> => {
            try {
                const canonicalName = await resolveUsername(
                    request.username,
                    currentUser,
                    controller.signal,
                );

                let counts: Record<string, number>;
                let resolvedRange: DateRange;
                let meta: FetchProgress;

                if (request.rangeSelection === 'all') {
                    const allTimeResult = await fetchAllTimeCounts({
                        username: canonicalName,
                        namespaceId: request.namespaceId,
                        todayKey: request.todayKey,
                        forceRefresh: request.forceRefresh,
                        signal: controller.signal,
                        onProgress: nextProgress => {
                            setProgress(nextProgress);
                        },
                    });
                    counts = allTimeResult.counts;
                    resolvedRange = allTimeResult.resolvedRange;
                    meta = {
                        fetchedEdits: allTimeResult.fetchedEdits,
                        requestCount: allTimeResult.requestCount,
                        cachedDays: allTimeResult.cachedDays,
                    };
                } else {
                    const rangeResult = await fetchDailyCounts({
                        username: canonicalName,
                        namespaceId: request.namespaceId,
                        startDate: request.dateRange.start,
                        endDate: request.dateRange.end,
                        todayKey: request.todayKey,
                        forceRefresh: request.forceRefresh,
                        signal: controller.signal,
                        onProgress: nextProgress => {
                            setProgress(nextProgress);
                        },
                    });
                    counts = rangeResult.counts;
                    resolvedRange = request.dateRange;
                    meta = {
                        fetchedEdits: rangeResult.fetchedEdits,
                        requestCount: rangeResult.requestCount,
                        cachedDays: rangeResult.cachedDays,
                    };
                }

                if (controller.signal.aborted) {
                    return;
                }
                const displayDates = enumerateDates(resolvedRange.start, resolvedRange.end);
                setResult({
                    query: { ...request, username: canonicalName, dateRange: resolvedRange },
                    stats: buildDailyStats(displayDates, counts),
                    meta,
                });
                setRequest(null);
                setSelectedDate(prev =>
                    prev && prev >= resolvedRange.start && prev <= resolvedRange.end ? prev : null,
                );
            } catch (error: unknown) {
                if (controller.signal.aborted || isAbortError(error)) {
                    return;
                }
                setErrorMessage(formatErrorMessage(error));
            } finally {
                if (abortRef.current === controller) {
                    abortRef.current = null;
                }
            }
        };

        void run();

        return () => {
            controller.abort();
        };
    }, [currentUser, request]);

    const handleClose = useCallback((): void => {
        dialogRef.current?.close();
    }, []);

    const showRelevantShortcut = Boolean(relevantUser && relevantUser !== query.username);
    const showSelfShortcut = query.username !== currentUser;
    let loadingLabel = showResult ? '正在更新统计…' : '正在拉取贡献记录…';
    if (request?.rangeSelection === 'all') {
        loadingLabel = showResult ? '正在更新全部历史统计…' : '正在拉取全部历史贡献…';
    }

    return (
        <dialog ref={dialogRef} class="des-dialog" aria-labelledby="des-dialog-title">
            <header class="des-header">
                <div class="des-header-main">
                    <h1 id="des-dialog-title" class="des-title">
                        每日编辑统计
                    </h1>
                    {showResult && (
                        <a
                            class="des-user-badge"
                            href={contributionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`打开 ${resolvedUser} 的用户贡献页`}
                        >
                            {resolvedUser}
                        </a>
                    )}
                </div>

                <div class="des-header-actions">
                    {showRelevantShortcut && relevantUser && (
                        <button
                            type="button"
                            class="des-btn des-btn--ghost"
                            disabled={loading}
                            onClick={() => {
                                handleSubmitUsername(relevantUser);
                            }}
                        >
                            查此用户
                        </button>
                    )}
                    {showSelfShortcut && (
                        <button
                            type="button"
                            class="des-btn des-btn--ghost"
                            disabled={loading}
                            onClick={() => {
                                handleSubmitUsername(currentUser);
                            }}
                        >
                            切回自己
                        </button>
                    )}
                    <button
                        type="button"
                        class="des-btn des-btn--ghost"
                        disabled={loading}
                        title="跳过本地缓存，重新拉取区间数据"
                        onClick={handleForceRefresh}
                    >
                        强制刷新
                    </button>
                    <button
                        type="button"
                        class="des-close-btn"
                        aria-label="关闭每日编辑统计弹窗"
                        autoFocus
                        onClick={handleClose}
                    >
                        ×
                    </button>
                </div>
            </header>

            <div class="des-body">
                <FilterBar
                    username={query.username}
                    namespaceId={query.namespaceId}
                    namespaceOptions={namespaceOptions}
                    rangeSelection={query.rangeSelection}
                    dateRange={query.dateRange}
                    todayKey={query.todayKey}
                    loading={loading}
                    onSubmitUsername={handleSubmitUsername}
                    onChangeNamespace={handleChangeNamespace}
                    onSelectPreset={handleSelectPreset}
                    onSelectAllTime={handleSelectAllTime}
                    onApplyCustomRange={handleApplyCustomRange}
                />

                <div class="des-result-area">
                    {loading && (
                        <div
                            class="des-status-banner des-status-banner--loading"
                            role="status"
                            aria-live="polite"
                        >
                            <span class="des-spinner" aria-hidden="true" />
                            <span class="des-status-text">
                                {loadingLabel}
                                {progress && progress.requestCount > 0
                                    ? ` 已获取 ${progress.fetchedEdits.toLocaleString()} 条（第 ${progress.requestCount} 页）`
                                    : ''}
                                {progress && progress.cachedDays > 0
                                    ? ` · 复用缓存 ${progress.cachedDays.toLocaleString()} 天`
                                    : ''}
                            </span>
                            <button
                                type="button"
                                class="des-btn des-btn--subtle"
                                onClick={handleCancelFetch}
                            >
                                取消
                            </button>
                        </div>
                    )}

                    {errorMessage && (
                        <div class="des-status-banner des-status-banner--error" role="alert">
                            <span class="des-status-text">{errorMessage}</span>
                            <button
                                type="button"
                                class="des-btn des-btn--subtle"
                                onClick={handleForceRefresh}
                            >
                                重试
                            </button>
                        </div>
                    )}

                    {result && summary && (
                        <div
                            class="des-results"
                            hidden={!showResult}
                            inert={loading}
                            aria-busy={loading}
                        >
                            <SummaryCards
                                summary={summary}
                                isAllTime={result.query.rangeSelection === 'all'}
                                onSelectDate={setSelectedDate}
                            />

                            <section
                                ref={chartRef}
                                class="des-chart-section"
                                aria-label="趋势可视化"
                            >
                                <div class="des-chart-header">
                                    <div
                                        class="des-segmented"
                                        role="group"
                                        aria-label="图表视图切换"
                                    >
                                        <button
                                            type="button"
                                            class={`des-segmented-btn ${viewMode === 'heatmap' ? 'des-segmented-btn--active' : ''}`}
                                            aria-pressed={viewMode === 'heatmap'}
                                            onClick={() => {
                                                setPreferredView('heatmap');
                                            }}
                                        >
                                            贡献格子
                                        </button>
                                        <button
                                            type="button"
                                            class={`des-segmented-btn ${viewMode === 'bar' ? 'des-segmented-btn--active' : ''}`}
                                            aria-pressed={viewMode === 'bar'}
                                            onClick={() => {
                                                setPreferredView('bar');
                                            }}
                                        >
                                            柱状图
                                        </button>
                                    </div>

                                    {lastMeta && (
                                        <span class="des-meta-hint">
                                            本次请求 {lastMeta.requestCount} 次（
                                            {lastMeta.fetchedEdits.toLocaleString()} 条）
                                            {lastMeta.cachedDays > 0
                                                ? ` · 缓存命中 ${lastMeta.cachedDays.toLocaleString()} 天`
                                                : ''}
                                        </span>
                                    )}
                                </div>

                                {viewMode === 'heatmap' ? (
                                    <HeatmapView
                                        dateRange={result.query.dateRange}
                                        stats={stats}
                                        maxCount={summary.peakCount}
                                        selectedDate={selectedDate}
                                        onSelectDate={setSelectedDate}
                                    />
                                ) : (
                                    <BarChartView
                                        stats={stats}
                                        maxCount={summary.peakCount}
                                        selectedDate={selectedDate}
                                        onSelectDate={setSelectedDate}
                                    />
                                )}
                            </section>

                            <DailyTable
                                stats={stats}
                                maxCount={summary.peakCount}
                                selectedDate={selectedDate}
                                onSelectDate={setSelectedDate}
                            />
                        </div>
                    )}
                </div>
            </div>

            <footer class="des-footer">
                <span>
                    数据来源：MediaWiki 用户贡献接口（按本地时区自然日统计，不含已删除编辑）
                </span>
            </footer>
        </dialog>
    );
};

export { StatsDialog };
export type { StatsDialogProps };
