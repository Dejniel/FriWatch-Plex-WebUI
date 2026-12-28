import {
  accountName,
  activityTab,
  estimateHistoryStatistics,
  playbackHours,
  playbackTimeline,
  readReportFilters,
  reportRange,
  summarizePlayback,
  type PlaybackStatistic,
} from "./playbackReports";

const now = new Date("2026-12-27T12:00:00Z");
const at = Date.parse("2026-12-26T00:00:00Z") / 1000;
const row: PlaybackStatistic = {
  accountId: "1",
  deviceId: "1",
  at,
  timespan: 3,
  type: 1,
  seconds: 3600,
  plays: 1,
};

it("keeps defaults and validates URL filters without mixing them with media details", () => {
  expect(
    readReportFilters(
      new URLSearchParams(
        "period=bad&account=secret&library=-2&q=%20Arrival%20&mid=12",
      ),
    ),
  ).toEqual({ period: "30d", account: "", library: "", query: "Arrival" });
  expect(activityTab(new URLSearchParams())).toBe("statistics");
  expect(activityTab(new URLSearchParams("tab=history"))).toBe("history");
});

it.each([
  ["7d", "2026-12-21T00:00:00Z", 3],
  ["30d", "2026-11-28T00:00:00Z", 3],
  ["month", "2026-12-01T00:00:00Z", 3],
  ["year", "2026-01-01T00:00:00Z", 1],
  ["all", "1970-01-01T00:00:00Z", 0],
] as const)(
  "uses one consistent UTC interval for %s",
  (period, start, timespan) => {
    expect(reportRange(period, now)).toEqual({
      from: Date.parse(start) / 1000,
      until: Date.parse("2026-12-28T00:00:00Z") / 1000,
      timespan,
    });
  },
);

it("sums user-hours across devices and simultaneous viewers using seconds, not media milliseconds", () => {
  const rows = [
    row,
    { ...row, deviceId: "2", seconds: 1800 },
    { ...row, accountId: "2", seconds: 7200, plays: 3 },
  ];
  const summary = summarizePlayback(rows);
  expect(summary.seconds).toBe(12600);
  expect(summary.plays).toBe(5);
  expect(summary.users).toEqual([
    { accountId: "2", seconds: 7200, plays: 3, missingDurations: 0 },
    { accountId: "1", seconds: 5400, plays: 2, missingDurations: 0 },
  ]);
  expect(playbackHours(summary.seconds)).toBe(
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(3.5),
  );
  expect(playbackHours(60)).toMatch(/^</);
  expect(summarizePlayback(rows, "1").seconds).toBe(5400);
  expect(summarizePlayback(rows, "99").users).toEqual([]);
});

it("estimates repeated history plays by full runtimes and keeps missing durations explicit", () => {
  const entry = {
    id: "one",
    accountId: "1",
    viewedAt: at + 3600,
    title: "Film",
    ratingKey: "9",
  };
  const rows = estimateHistoryStatistics(
    [
      entry,
      { ...entry, id: "two", viewedAt: at + 7200 },
      { ...entry, id: "three", accountId: "2", duration: 30000 },
      { ...entry, id: "four", accountId: "2", ratingKey: "deleted" },
      { ...entry, id: "five", accountId: "2", ratingKey: undefined },
    ],
    new Map([["9", 7200000]]),
    reportRange("30d", now),
  );
  expect(rows).toHaveLength(2);
  const summary = summarizePlayback(rows);
  expect(summary).toMatchObject({
    plays: 5,
    seconds: 14430,
    missingDurations: 2,
  });
  expect(summary.buckets).toEqual([{ at, seconds: 14430 }]);
  expect(summarizePlayback(rows, "1")).toMatchObject({
    plays: 2,
    seconds: 14400,
    missingDurations: 0,
  });
  expect(summarizePlayback(rows, "2")).toMatchObject({
    plays: 3,
    seconds: 30,
    missingDurations: 2,
  });
});

it.each(["year", "all"] as const)(
  "keeps estimated %s buckets aligned with the native chart",
  (period) => {
    const range = reportRange(period, now);
    const rows = estimateHistoryStatistics(
      [
        {
          id: "one",
          accountId: "1",
          viewedAt: at,
          title: "Track",
          duration: 120000,
        },
      ],
      new Map(),
      range,
    );
    expect(rows[0].at).toBe(
      Date.UTC(2026, period === "all" ? 0 : 11, 1) / 1000,
    );
    expect(
      playbackTimeline(summarizePlayback(rows).buckets, range).reduce(
        (sum, bucket) => sum + bucket.seconds,
        0,
      ),
    ).toBe(120);
  },
);

it("fills missing calendar buckets with zeros and retains the available yearly extent", () => {
  const range = reportRange("7d", now);
  const timeline = playbackTimeline([{ at, seconds: 3600 }], range);
  expect(timeline).toHaveLength(7);
  expect(timeline.reduce((sum, item) => sum + item.seconds, 0)).toBe(3600);
  expect(timeline[0].seconds).toBe(0);
  const years = playbackTimeline(
    [{ at: Date.UTC(2024, 0, 1) / 1000, seconds: 120 }],
    reportRange("all", now),
  );
  expect(years).toHaveLength(3);
  expect(years.map((bucket) => bucket.seconds)).toEqual([120, 0, 0]);
});

it("keeps historical users identifiable after their account directory entry disappears", () => {
  expect(accountName([{ id: "1", name: "Owner" }], "1")).toBe("Owner");
  expect(accountName([], "2")).toBe("User 2");
  expect(accountName([{ id: "2", name: "" }], "2")).toBe("User 2");
  expect(accountName([{ id: "3" }], "3")).toBe("User 3");
});
