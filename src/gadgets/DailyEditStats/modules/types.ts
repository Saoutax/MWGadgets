/** 预设时间跨度（天）。 */
type PresetRange = 7 | 30 | 90 | 180 | 365;

/** 当前时间范围选择模式：固定天数预设、全部历史或自定义区间。 */
type RangeSelection = PresetRange | 'all' | 'custom';

/** 图表视图模式。 */
type ChartViewMode = 'heatmap' | 'bar';

/** 明细表格排序方式。 */
type TableSortKey = 'date-desc' | 'date-asc' | 'count-desc' | 'delta-desc';

/** GitHub 风格热力图 5 级强度。 */
type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

/** 命名空间下拉选项。 */
interface NamespaceOption {
    /** `'all'` 表示全站，否则为非负命名空间编号字符串。 */
    id: string;
    /** 展示名称。 */
    label: string;
}

/** 本地闭区间日期范围（均为 `YYYY-MM-DD`）。 */
interface DateRange {
    /** 起始日期（含）。 */
    start: string;
    /** 结束日期（含）。 */
    end: string;
}

/** 单日编辑与环比统计记录。 */
interface DailyStat {
    /** 本地自然日 `YYYY-MM-DD`。 */
    date: string;
    /** 当日编辑次数。 */
    count: number;
    /** 较前一日增减（`count - prevCount`）。 */
    delta: number;
    /** 较前一日变化率（`delta / prevCount`）；前一日为 0 时为 `null`。 */
    deltaRate: number | null;
}

/** 按月聚合的编辑统计记录（用于跨度超过一年的柱状图）。 */
interface MonthlyStat {
    /** 本地自然月 `YYYY-MM`。 */
    month: string;
    /** 当月总编辑次数。 */
    count: number;
    /** 当月有编辑的天数。 */
    activeDays: number;
    /** 当月落在统计区间内的自然日数。 */
    totalDays: number;
    /** 较上月编辑数增减；区间首月为 `null`。 */
    delta: number | null;
}

/** 区间概览卡片指标。 */
interface SummaryMetrics {
    /** 区间末日（当区间含今日时即为今日）。 */
    latestDate: string;
    /** 区间末日是否为今日。 */
    latestIsToday: boolean;
    /** 末日/今日编辑数。 */
    latestCount: number;
    /** 末日/今日较前一日增减。 */
    latestDelta: number;
    /** 区间总编辑数。 */
    totalEdits: number;
    /** 区间总天数。 */
    totalDays: number;
    /** 区间内有编辑的天数。 */
    activeDays: number;
    /** 区间日均编辑数。 */
    averageEdits: number;
    /** 区间内最长连续活跃天数。 */
    longestStreak: number;
    /** 单日最高编辑数。 */
    peakCount: number;
    /** 单日最高编辑数对应日期；区间全为 0 时为 `null`。 */
    peakDate: string | null;
}

/** 拉取贡献数据时的实时进度信息。 */
interface FetchProgress {
    /** 已从 API 拉取的贡献条数。 */
    fetchedEdits: number;
    /** 已发出的分页请求次数。 */
    requestCount: number;
    /** 本次命中本地缓存的历史天数。 */
    cachedDays: number;
}

/** GitHub 风格日历热力图的单个日期格。 */
interface CalendarCell {
    /** 本地自然日 `YYYY-MM-DD`。 */
    date: string;
    /** 是否位于所选统计区间内；周首尾补齐格为 `false`。 */
    inRange: boolean;
    /** 对应日期的统计数据；区间外为 `null`。 */
    stat: DailyStat | null;
}

/** 日历热力图顶部月份刻度。 */
interface CalendarMonthLabel {
    /** 所在的周列索引（0 起始）。 */
    weekIndex: number;
    /** 月份标签文本（如 `12月`）。 */
    label: string;
}

/** GitHub 风格日历热力图完整网格。 */
interface CalendarGrid {
    /** 周列数组，每列严格 7 格（周日→周六）。 */
    weeks: CalendarCell[][];
    /** 顶部月份标签列表。 */
    monthLabels: CalendarMonthLabel[];
}

export type {
    CalendarCell,
    CalendarGrid,
    CalendarMonthLabel,
    ChartViewMode,
    DailyStat,
    DateRange,
    FetchProgress,
    HeatmapLevel,
    MonthlyStat,
    NamespaceOption,
    PresetRange,
    RangeSelection,
    SummaryMetrics,
    TableSortKey,
};
