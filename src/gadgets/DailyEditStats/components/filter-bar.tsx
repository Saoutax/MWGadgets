import type { FunctionalComponent, TargetedEvent, TargetedSubmitEvent } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { isValidDateKey, MIN_CUSTOM_DATE } from '../date';
import type { DateRange, NamespaceOption, PresetRange, RangeSelection } from '../types';

/** 筛选控制条属性。 */
interface FilterBarProps {
    /** 当前已生效的目标用户名。 */
    username: string;
    /** 当前已选命名空间编号（`'all'` 或非负编号字符串）。 */
    namespaceId: string;
    /** 站点命名空间选项列表。 */
    namespaceOptions: NamespaceOption[];
    /** 当前时间范围模式。 */
    rangeSelection: RangeSelection;
    /** 当前生效的起止日期。 */
    dateRange: DateRange;
    /** 今日键 `YYYY-MM-DD`，用作日期输入上限。 */
    todayKey: string;
    /** 是否处于加载中。 */
    loading: boolean;
    /** 提交新用户名时回调。 */
    onSubmitUsername: (username: string) => void;
    /** 切换命名空间时回调。 */
    onChangeNamespace: (namespaceId: string) => void;
    /** 切换预设时间范围时回调。 */
    onSelectPreset: (days: PresetRange) => void;
    /** 选择查看全部历史（无视时间）时回调。 */
    onSelectAllTime: () => void;
    /** 应用自定义日期范围时回调。 */
    onApplyCustomRange: (range: DateRange) => void;
}

const PRESET_OPTIONS: ReadonlyArray<{ days: PresetRange; label: string }> = [
    { days: 7, label: '近 7 天' },
    { days: 30, label: '近 30 天' },
    { days: 90, label: '近 90 天' },
    { days: 180, label: '近 180 天' },
    { days: 365, label: '近一年' },
];

const FilterBar: FunctionalComponent<FilterBarProps> = ({
    username,
    namespaceId,
    namespaceOptions,
    rangeSelection,
    dateRange,
    todayKey,
    loading,
    onSubmitUsername,
    onChangeNamespace,
    onSelectPreset,
    onSelectAllTime,
    onApplyCustomRange,
}) => {
    const [userInput, setUserInput] = useState<string>(username);
    const [customOpen, setCustomOpen] = useState<boolean>(rangeSelection === 'custom');
    const [customStart, setCustomStart] = useState<string>(dateRange.start);
    const [customEnd, setCustomEnd] = useState<string>(dateRange.end);
    const [rangeError, setRangeError] = useState<string | null>(null);

    useEffect(() => {
        setUserInput(username);
    }, [username]);

    useEffect(() => {
        setCustomStart(dateRange.start);
        setCustomEnd(dateRange.end);
        if (rangeSelection !== 'custom') {
            setCustomOpen(false);
            setRangeError(null);
        }
    }, [dateRange.start, dateRange.end, rangeSelection]);

    const handleUserSubmit = (event: TargetedSubmitEvent<HTMLFormElement>): void => {
        event.preventDefault();
        const trimmed = userInput.trim();
        if (!trimmed) {
            return;
        }
        onSubmitUsername(trimmed);
    };

    const handleNamespaceChange = (event: TargetedEvent<HTMLSelectElement>): void => {
        onChangeNamespace(event.currentTarget.value);
    };

    const handleCustomSubmit = (event: TargetedSubmitEvent<HTMLFormElement>): void => {
        event.preventDefault();
        if (!isValidDateKey(customStart) || !isValidDateKey(customEnd)) {
            setRangeError('请选择有效的起止日期。');
            return;
        }
        if (customStart < MIN_CUSTOM_DATE) {
            setRangeError(`起始日期不能早于 ${MIN_CUSTOM_DATE}。`);
            return;
        }
        if (customStart > customEnd) {
            setRangeError('起始日期不能晚于结束日期。');
            return;
        }
        if (customEnd > todayKey) {
            setRangeError('结束日期不能晚于今天。');
            return;
        }
        setRangeError(null);
        onApplyCustomRange({ start: customStart, end: customEnd });
    };

    return (
        <section class="des-filters" aria-label="查询条件">
            <div class="des-filter-row">
                <form class="des-user-form" onSubmit={handleUserSubmit}>
                    <label class="des-field-label" htmlFor="des-username-input">
                        用户名
                    </label>
                    <div class="des-input-group">
                        <input
                            id="des-username-input"
                            class="des-input"
                            type="text"
                            value={userInput}
                            placeholder="输入维基用户名"
                            autoComplete="off"
                            onInput={event => {
                                setUserInput(event.currentTarget.value);
                            }}
                        />
                        <button
                            type="submit"
                            class="des-btn des-btn--primary"
                            disabled={loading || !userInput.trim()}
                        >
                            查询
                        </button>
                    </div>
                </form>

                <div class="des-ns-field">
                    <label class="des-field-label" htmlFor="des-namespace-select">
                        命名空间
                    </label>
                    <select
                        id="des-namespace-select"
                        class="des-select"
                        value={namespaceId}
                        disabled={loading}
                        onChange={handleNamespaceChange}
                    >
                        {namespaceOptions.map(option => (
                            <option key={option.id} value={option.id}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div class="des-range-row">
                <span class="des-field-label">时间范围</span>
                <div class="des-preset-group" role="group" aria-label="预设时间范围">
                    {PRESET_OPTIONS.map(option => {
                        const active = !customOpen && rangeSelection === option.days;
                        return (
                            <button
                                key={option.days}
                                type="button"
                                class={`des-chip ${active ? 'des-chip--active' : ''}`}
                                aria-pressed={active}
                                disabled={loading}
                                onClick={() => {
                                    setCustomOpen(false);
                                    setRangeError(null);
                                    onSelectPreset(option.days);
                                }}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                    <button
                        type="button"
                        class={`des-chip ${!customOpen && rangeSelection === 'all' ? 'des-chip--active' : ''}`}
                        aria-pressed={!customOpen && rangeSelection === 'all'}
                        disabled={loading}
                        title="查看该用户在当前命名空间下的全部历史编辑（无视时间）"
                        onClick={() => {
                            setCustomOpen(false);
                            setRangeError(null);
                            onSelectAllTime();
                        }}
                    >
                        全部
                    </button>
                    <button
                        type="button"
                        class={`des-chip ${customOpen || rangeSelection === 'custom' ? 'des-chip--active' : ''}`}
                        aria-pressed={customOpen || rangeSelection === 'custom'}
                        aria-expanded={customOpen}
                        disabled={loading}
                        onClick={() => {
                            setCustomOpen(prev => !prev);
                            setRangeError(null);
                        }}
                    >
                        自定义
                    </button>
                </div>
            </div>

            <div class="des-custom-panel" inert={!customOpen}>
                <div>
                    <form class="des-custom-range" onSubmit={handleCustomSubmit}>
                        <label class="des-date-label">
                            <span>开始</span>
                            <input
                                class="des-input des-input--date"
                                type="date"
                                value={customStart}
                                min={MIN_CUSTOM_DATE}
                                max={todayKey}
                                onInput={event => {
                                    setCustomStart(event.currentTarget.value);
                                }}
                            />
                        </label>
                        <span class="des-date-sep" aria-hidden="true">
                            至
                        </span>
                        <label class="des-date-label">
                            <span>结束</span>
                            <input
                                class="des-input des-input--date"
                                type="date"
                                value={customEnd}
                                min={MIN_CUSTOM_DATE}
                                max={todayKey}
                                onInput={event => {
                                    setCustomEnd(event.currentTarget.value);
                                }}
                            />
                        </label>
                        <button type="submit" class="des-btn des-btn--primary" disabled={loading}>
                            应用范围
                        </button>
                        {rangeError && (
                            <p class="des-inline-error" role="alert">
                                {rangeError}
                            </p>
                        )}
                    </form>
                </div>
            </div>
        </section>
    );
};

export { FilterBar };
export type { FilterBarProps };
