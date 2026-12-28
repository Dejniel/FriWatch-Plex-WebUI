import {
  accountName,
  mergePlaybackAccounts,
  activityTab,
  estimateHistoryStatistics,
  playbackHours,
  hasPlaybackTime,
  playbackTimeline,
  readReportFilters,
  reportRange,
  summarizePlayback,
  type PlaybackStatistic,
} from "./playbackReports";

const now = new Date("2026-12-27T12:00:00");
const at = Date.parse("2026-12-26T00:00:00") / 1000;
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
  ["7d", "2026-12-21T00:00:00", 3],
  ["30d", "2026-11-28T00:00:00", 3],
  ["month", "2026-12-01T00:00:00", 3],
  ["year", "2026-01-01T00:00:00", 1],
  ["all", "1970-01-01T00:00:00Z", 0],
] as const)(
  "uses one consistent local calendar interval for %s",
  (period, start, timespan) => {
    expect(reportRange(period, now)).toEqual({
      from: start === "1970-01-01T00:00:00Z" ? 0 : Date.parse(start) / 1000,
      until: Date.parse("2026-12-28T00:00:00") / 1000,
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
    {
      accountId: "2",
      seconds: 7200,
      plays: 3,
      missingDurations: 0,
      estimatedSeconds: 0,
      estimatedPlays: 0,
    },
    {
      accountId: "1",
      seconds: 5400,
      plays: 2,
      missingDurations: 0,
      estimatedSeconds: 0,
      estimatedPlays: 0,
    },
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
  expect(summary.buckets).toEqual([
    { at, seconds: 14430, estimatedSeconds: 14430 },
  ]);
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

it("combines measured and estimated hours consistently across totals, ranking, periods and user filters", () => {
  const rows = [
    row,
    { ...row, accountId: "2", seconds: 5400 },
    { ...row, seconds: 7200, estimated: true },
    { ...row, accountId: "3", seconds: 1800, estimated: true },
  ];
  const summary = summarizePlayback(rows);
  expect(summary).toMatchObject({
    seconds: 18000,
    plays: 4,
    estimatedSeconds: 9000,
    estimatedPlays: 2,
  });
  expect(summary.users.map((user) => user.accountId)).toEqual(["1", "2", "3"]);
  expect(summary.users[0]).toMatchObject({
    seconds: 10800,
    estimatedSeconds: 7200,
  });
  expect(summary.buckets).toEqual([
    { at, seconds: 18000, estimatedSeconds: 9000 },
  ]);
  expect(
    playbackTimeline(summary.buckets, reportRange("30d", now)).reduce(
      (totals, bucket) => ({
        seconds: totals.seconds + bucket.seconds,
        estimatedSeconds: totals.estimatedSeconds + bucket.estimatedSeconds,
      }),
      { seconds: 0, estimatedSeconds: 0 },
    ),
  ).toEqual({ seconds: 18000, estimatedSeconds: 9000 });
  expect(summarizePlayback(rows, "1")).toMatchObject({
    seconds: 10800,
    plays: 2,
    estimatedSeconds: 7200,
    estimatedPlays: 1,
  });
  expect(summarizePlayback(rows, "2").estimatedPlays).toBe(0);
});

it("keeps measured partial time when every newer runtime is unavailable", () => {
  const summary = summarizePlayback([
    { ...row, seconds: 68, plays: 0 },
    { ...row, seconds: 0, plays: 1, missingDurations: 1, estimated: true },
  ]);
  expect(summary).toMatchObject({
    seconds: 68,
    plays: 1,
    estimatedSeconds: 0,
    estimatedPlays: 1,
    missingDurations: 1,
  });
  expect(hasPlaybackTime(summary)).toBe(true);
  expect(hasPlaybackTime(summary.users[0])).toBe(true);
  expect(
    hasPlaybackTime(
      summarizePlayback([
        { ...row, seconds: 0, plays: 1, missingDurations: 1, estimated: true },
      ]),
    ),
  ).toBe(false);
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
      new Date(2026, period === "all" ? 0 : 11, 1).getTime() / 1000,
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
    [{ at: new Date(2024, 0, 1).getTime() / 1000, seconds: 120 }],
    reportRange("all", now),
  );
  expect(years).toHaveLength(3);
  expect(years.map((bucket) => bucket.seconds)).toEqual([120, 0, 0]);
});

it("keeps historical users identifiable after their account directory entry disappears", () => {
  expect(accountName([{ id: "1", name: "Owner" }], "1")).toBe("Owner");
  expect(accountName([], "2")).toBe("Unknown user · #2");
  expect(accountName([{ id: "2", name: "" }], "2")).toBe("Unknown user · #2");
  expect(accountName([{ id: "3" }], "3")).toBe("Unknown user · #3");
});

it("merges local identities without treating Home IDs or duplicate names as identity", () => {
  expect(
    mergePlaybackAccounts(
      [
        [
          { id: "42", name: "Old name" },
          { id: "90", name: "Removed account" },
        ],
        [
          { id: "1", name: "Owner" },
          { id: "42", name: "Outside Home" },
          { id: "3" },
          { id: "4", name: "" },
          { id: "100", name: "Outside Home" },
        ],
      ],
      ["3", "5"],
    ),
  ).toEqual([
    { id: "1", name: "Owner" },
    { id: "3" },
    { id: "5" },
    { id: "42", name: "Outside Home" },
    { id: "100", name: "Outside Home" },
    { id: "90", name: "Removed account" },
  ]);
  expect(
    mergePlaybackAccounts([[{ id: "42", name: "Known" }], [{ id: "42" }]]),
  ).toEqual([{ id: "42", name: "Known" }]);
});
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

it.each([
  ["Europe/Warsaw", [2026, 2, 30], [2026, 9, 26]],
  ["America/New_York", [2026, 2, 10], [2026, 10, 3]],
] as const)(
  "keeps Plex calendar buckets and DST days aligned in %s",
  (zone, spring, autumn) => {
    const moduleUrl = pathToFileURL(
      resolve("src/features/server-activity/model/playbackReports.ts"),
    ).href;
    const result = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `
    import {reportRange,playbackTimeline} from ${JSON.stringify(moduleUrl)};
    const now=new Date(2026,11,27,12);
    const years=playbackTimeline([{at:new Date(2023,0,1).getTime()/1000,seconds:68}],reportRange('all',now));
    function days(date){
      const range=reportRange('7d',new Date(...date,12));
      const rows=playbackTimeline([{at:range.from,seconds:1}],range);
      return {count:rows.length,gaps:rows.slice(1).map((row,i)=>row.at-rows[i].at),seconds:rows.reduce((sum,row)=>sum+row.seconds,0)};
    }
    console.log(JSON.stringify({years:years.map(row=>new Date(row.at*1000).getFullYear()),spring:days(${JSON.stringify(spring)}),autumn:days(${JSON.stringify(autumn)})}));
  `,
        ],
        { encoding: "utf8", env: { ...process.env, TZ: zone } },
      ),
    );
    expect(result.years).toEqual([2023, 2024, 2025, 2026]);
    expect(result.spring.count).toBe(7);
    expect(result.spring.gaps).toContain(23 * 3600);
    expect(result.autumn.count).toBe(7);
    expect(result.autumn.gaps).toContain(25 * 3600);
    expect(result.spring.seconds).toBe(1);
    expect(result.autumn.seconds).toBe(1);
  },
);
