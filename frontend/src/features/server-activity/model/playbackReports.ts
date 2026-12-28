export const reportPeriods = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  month: "This month",
  year: "This year",
  all: "All available time",
} as const;
export type ReportPeriod = keyof typeof reportPeriods;
export type ActivityTab = "statistics" | "history" | "now";
export interface ReportFilters {
  period: ReportPeriod;
  account: string;
  library: string;
  query: string;
}
export type ReportUpdate = Partial<ReportFilters & { tab: ActivityTab }>;
export interface ReportRange {
  from: number;
  until: number;
  timespan: 0 | 1 | 3;
}
export interface PlaybackAccount {
  id: string;
  name?: string;
}
export interface PlaybackStatisticPoint {
  accountId: string;
  at: number;
  plays: number;
  seconds: number;
  missingDurations?: number;
}
export interface PlaybackStatistic extends PlaybackStatisticPoint {
  deviceId: string;
  timespan: number;
  type: number;
}
export interface PlaybackStatisticsReport {
  source: "plex" | "history";
  rows: PlaybackStatisticPoint[];
}
export interface PlaybackHistoryItem {
  id: string;
  accountId: string;
  viewedAt: number;
  title: string;
  subtitle?: string;
  ratingKey?: string;
  type?: string;
  parentRatingKey?: string;
  grandparentRatingKey?: string;
  librarySectionID?: number;
  /** Full title runtime in milliseconds, when the history response includes it. */
  duration?: number;
}
export interface HistoryCursor {
  offset: number;
  until: number;
  total?: number;
  lastId?: string;
}
export interface PlaybackHistoryPage {
  items: PlaybackHistoryItem[];
  checked: number;
  next: HistoryCursor | null;
}

export function readReportFilters(params: URLSearchParams): ReportFilters {
  const period = params.get("period") ?? "30d";
  const id = (key: string) => {
    const value = params.get(key) ?? "";
    return /^\d+$/.test(value) ? value : "";
  };
  return {
    period: Object.hasOwn(reportPeriods, period)
      ? (period as ReportPeriod)
      : "30d",
    account: id("account"),
    library: id("library"),
    query: (params.get("q") ?? "").trim().slice(0, 200),
  };
}
export function activityTab(params: URLSearchParams): ActivityTab {
  const tab = params.get("tab");
  return tab === "history" || tab === "now" ? tab : "statistics";
}

/** Use one resolution, never sum overlapping daily/monthly/yearly rollups. */
export function reportRange(
  period: ReportPeriod,
  now = new Date(),
): ReportRange {
  const year = now.getUTCFullYear(),
    month = now.getUTCMonth(),
    day = now.getUTCDate();
  const until = Date.UTC(year, month, day + 1) / 1000;
  const from =
    period === "all"
      ? 0
      : period === "year"
        ? Date.UTC(year, 0, 1) / 1000
        : period === "month"
          ? Date.UTC(year, month, 1) / 1000
          : Date.UTC(year, month, day - (period === "7d" ? 6 : 29)) / 1000;
  return {
    from,
    until,
    timespan: period === "all" ? 0 : period === "year" ? 1 : 3,
  };
}

export function summarizePlayback(
  rows: PlaybackStatisticPoint[],
  account = "",
) {
  const users = new Map<
    string,
    {
      accountId: string;
      seconds: number;
      plays: number;
      missingDurations: number;
    }
  >();
  const buckets = new Map<number, number>();
  let seconds = 0,
    plays = 0,
    missingDurations = 0;
  for (const row of rows) {
    if (account && row.accountId !== account) continue;
    seconds += row.seconds;
    plays += row.plays;
    missingDurations += row.missingDurations ?? 0;
    const user = users.get(row.accountId) ?? {
      accountId: row.accountId,
      seconds: 0,
      plays: 0,
      missingDurations: 0,
    };
    user.seconds += row.seconds;
    user.plays += row.plays;
    user.missingDurations += row.missingDurations ?? 0;
    users.set(row.accountId, user);
    buckets.set(row.at, (buckets.get(row.at) ?? 0) + row.seconds);
  }
  return {
    seconds,
    plays,
    missingDurations,
    users: [...users.values()]
      .filter((user) => user.seconds || user.plays)
      .sort(
        (a, b) =>
          b.seconds - a.seconds ||
          b.plays - a.plays ||
          a.accountId.localeCompare(b.accountId),
      ),
    buckets: [...buckets]
      .sort(([a], [b]) => a - b)
      .map(([at, seconds]) => ({ at, seconds })),
  };
}
export type PlaybackSummary = ReturnType<typeof summarizePlayback>;

export function estimateHistoryStatistics(
  items: readonly PlaybackHistoryItem[],
  durations: ReadonlyMap<string, number>,
  range: ReportRange,
): PlaybackStatisticPoint[] {
  const groups = new Map<string, Required<PlaybackStatisticPoint>>();
  for (const item of items) {
    const at = playbackBucket(item.viewedAt, range.timespan);
    const key = JSON.stringify([item.accountId, at]);
    const row = groups.get(key) ?? {
      accountId: item.accountId,
      at,
      plays: 0,
      seconds: 0,
      missingDurations: 0,
    };
    const duration =
      item.duration ||
      (item.ratingKey ? durations.get(item.ratingKey) : undefined);
    row.plays += 1;
    if (duration && duration > 0) row.seconds += duration / 1000;
    else row.missingDurations += 1;
    groups.set(key, row);
  }
  return [...groups.values()];
}

function playbackBucket(at: number, timespan: ReportRange["timespan"]) {
  const date = new Date(at * 1000);
  return (
    Date.UTC(
      date.getUTCFullYear(),
      timespan === 0 ? 0 : date.getUTCMonth(),
      timespan === 3 ? date.getUTCDate() : 1,
    ) / 1000
  );
}

export function playbackHours(seconds: number) {
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  return seconds > 0 && seconds < 180
    ? `<${format.format(0.1)}`
    : format.format(seconds / 3600);
}
export function playbackTimeline(
  buckets: { at: number; seconds: number }[],
  range: ReportRange,
) {
  if (!buckets.length) return [];
  const start = (at: number) => playbackBucket(at, range.timespan);
  const values = new Map<number, number>();
  for (const bucket of buckets) {
    const at = start(bucket.at);
    values.set(at, (values.get(at) ?? 0) + bucket.seconds);
  }
  const cursor = new Date(start(range.from || buckets[0].at) * 1000);
  const result: { at: number; seconds: number }[] = [];
  while (cursor.getTime() / 1000 < range.until) {
    const at = cursor.getTime() / 1000;
    result.push({ at, seconds: values.get(at) ?? 0 });
    if (range.timespan === 0)
      cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
    else if (range.timespan === 1) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}
export function accountName(accounts: PlaybackAccount[], id: string) {
  return (
    accounts.find((account) => account.id === id)?.name?.trim() || `User ${id}`
  );
}
export function historyMatches(item: PlaybackHistoryItem, query: string) {
  return `${item.title} ${item.subtitle ?? ""}`
    .toLocaleLowerCase()
    .includes(query.toLocaleLowerCase());
}
