import type {
  PlaybackAccount,
  PlaybackStatistic,
  PlaybackStatisticsSnapshot,
  PlaybackReportRange as ReportRange,
} from "@friwatch/contracts";
export type {
  PlaybackAccount,
  PlaybackStatistic,
  PlaybackReportRange as ReportRange,
} from "@friwatch/contracts";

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
export interface PlaybackStatisticPoint {
  accountId: string;
  at: number;
  plays: number;
  seconds: number;
  missingDurations?: number;
  estimated?: boolean;
}
export type PlaybackStatisticsSource =
  | { source: "plex"; rows: PlaybackStatistic[]; accounts: PlaybackAccount[] }
  | {
      source: "snapshot";
      rows: PlaybackStatistic[];
      accounts: PlaybackAccount[];
      snapshot: PlaybackStatisticsSnapshot;
    }
  | { source: "history" };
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
  const year = now.getFullYear(),
    month = now.getMonth(),
    day = now.getDate();
  const until = new Date(year, month, day + 1).getTime() / 1000;
  const from =
    period === "all"
      ? 0
      : period === "year"
        ? new Date(year, 0, 1).getTime() / 1000
        : period === "month"
          ? new Date(year, month, 1).getTime() / 1000
          : new Date(year, month, day - (period === "7d" ? 6 : 29)).getTime() /
            1000;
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
      estimatedSeconds: number;
      estimatedPlays: number;
    }
  >();
  const buckets = new Map<
    number,
    { seconds: number; estimatedSeconds: number }
  >();
  let seconds = 0,
    plays = 0,
    missingDurations = 0,
    estimatedSeconds = 0,
    estimatedPlays = 0;
  for (const row of rows) {
    if (account && row.accountId !== account) continue;
    const estimatedTime = row.estimated ? row.seconds : 0;
    const estimatedCount = row.estimated ? row.plays : 0;
    seconds += row.seconds;
    plays += row.plays;
    missingDurations += row.missingDurations ?? 0;
    estimatedSeconds += estimatedTime;
    estimatedPlays += estimatedCount;
    const user = users.get(row.accountId) ?? {
      accountId: row.accountId,
      seconds: 0,
      plays: 0,
      missingDurations: 0,
      estimatedSeconds: 0,
      estimatedPlays: 0,
    };
    user.seconds += row.seconds;
    user.plays += row.plays;
    user.missingDurations += row.missingDurations ?? 0;
    user.estimatedSeconds += estimatedTime;
    user.estimatedPlays += estimatedCount;
    users.set(row.accountId, user);
    const bucket = buckets.get(row.at) ?? { seconds: 0, estimatedSeconds: 0 };
    bucket.seconds += row.seconds;
    bucket.estimatedSeconds += estimatedTime;
    buckets.set(row.at, bucket);
  }
  return {
    seconds,
    plays,
    missingDurations,
    estimatedSeconds,
    estimatedPlays,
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
      .map(([at, values]) => ({ at, ...values })),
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
      estimated: true,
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
    new Date(
      date.getFullYear(),
      timespan === 0 ? 0 : date.getMonth(),
      timespan === 3 ? date.getDate() : 1,
    ).getTime() / 1000
  );
}

export function playbackHours(seconds: number) {
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  return seconds > 0 && seconds < 180
    ? `<${format.format(0.1)}`
    : format.format(seconds / 3600);
}
export function hasPlaybackTime(
  totals: Pick<PlaybackSummary, "seconds" | "plays" | "missingDurations">,
) {
  return (
    totals.seconds > 0 ||
    totals.plays === 0 ||
    totals.missingDurations < totals.plays
  );
}
export function playbackTimeline(
  buckets: { at: number; seconds: number; estimatedSeconds?: number }[],
  range: ReportRange,
) {
  if (!buckets.length) return [];
  const start = (at: number) => playbackBucket(at, range.timespan);
  const values = new Map<
    number,
    { seconds: number; estimatedSeconds: number }
  >();
  for (const bucket of buckets) {
    const at = start(bucket.at);
    const value = values.get(at) ?? { seconds: 0, estimatedSeconds: 0 };
    value.seconds += bucket.seconds;
    value.estimatedSeconds += bucket.estimatedSeconds ?? 0;
    values.set(at, value);
  }
  const cursor = new Date(start(range.from || buckets[0].at) * 1000);
  const result: { at: number; seconds: number; estimatedSeconds: number }[] =
    [];
  while (cursor.getTime() / 1000 < range.until) {
    const at = cursor.getTime() / 1000;
    result.push({
      at,
      ...(values.get(at) ?? { seconds: 0, estimatedSeconds: 0 }),
    });
    if (range.timespan === 0) cursor.setFullYear(cursor.getFullYear() + 1);
    else if (range.timespan === 1) cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}
export function accountName(accounts: PlaybackAccount[], id: string) {
  return (
    accounts.find((account) => account.id === id)?.name?.trim() ||
    `Unknown user · #${id}`
  );
}
/** Local PMS identities only. Current names win; historical names remain useful. */
export function mergePlaybackAccounts(
  directories: readonly (readonly PlaybackAccount[])[],
  referencedIds: readonly string[] = [],
): PlaybackAccount[] {
  const accounts = new Map<string, PlaybackAccount>();
  for (const directory of directories) {
    for (const account of directory) {
      const previous = accounts.get(account.id);
      const name = account.name?.trim() || previous?.name;
      accounts.set(account.id, { id: account.id, ...(name ? { name } : {}) });
    }
  }
  for (const id of referencedIds) {
    if (id && !accounts.has(id)) accounts.set(id, { id });
  }
  const referenced = new Set(referencedIds);
  return [...accounts.values()]
    .filter((account) => account.name || referenced.has(account.id))
    .sort((a, b) =>
      a.id === b.id
        ? 0
        : a.id === "1"
          ? -1
          : b.id === "1"
            ? 1
            : (a.name ?? "").localeCompare(b.name ?? "") ||
              a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
}
export function historyMatches(item: PlaybackHistoryItem, query: string) {
  return `${item.title} ${item.subtitle ?? ""}`
    .toLocaleLowerCase()
    .includes(query.toLocaleLowerCase());
}
