import { ProxiedRequest } from "shared/api/backend";
import { PlexRequestError } from "shared/api/PlexClient";
import type { CapturedPlexSession } from "features/session/model";
import {
  createPlaybackReportsApi,
  PlaybackHistoryChangedError,
  readPlaybackAccounts,
  readPlaybackStatistics,
} from "./playbackReports";
import { reportRange, type ReportFilters } from "../model/playbackReports";

vi.mock("shared/api/backend", () => ({
  ProxiedRequest: vi.fn(),
  getBackendURL: () => "",
}));
const transport = vi.mocked(ProxiedRequest);
const range = reportRange("30d", new Date("2026-12-27T12:00:00Z"));
const statistic = {
  accountID: 1,
  deviceID: 2,
  at: Date.UTC(2026, 11, 26) / 1000,
  timespan: 3,
  metadataType: 1,
  count: 2,
  duration: 7200,
};
const filters: ReportFilters = {
  period: "30d",
  account: "1",
  library: "2",
  query: "arrival",
};
const history = {
  historyKey: "/status/sessions/history/1",
  accountID: 1,
  viewedAt: statistic.at,
  title: "Arrival",
  type: "movie",
  ratingKey: "9",
  librarySectionID: "2",
};
const envelope = (field: string, rows: unknown[]) => ({
  MediaContainer: { size: rows.length, [field]: rows },
});
const session: CapturedPlexSession = {
  token: "captured-token",
  scope: { serverId: "server", profileKey: "owner" },
  revision: 1,
  isCurrent: () => true,
  assertCurrent: vi.fn(),
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(session.assertCurrent).mockImplementation(() => {});
});

it("decodes local PMS accounts, retaining accounts whose names Plex no longer provides", () => {
  expect(
    readPlaybackAccounts(envelope("Account", [{ id: 1, name: "Owner" }])),
  ).toEqual([{ id: "1", name: "Owner" }]);
  expect(
    readPlaybackAccounts(
      envelope("Account", [
        { id: 1, name: "Administrator" },
        { id: 2, name: "" },
        { id: 3 },
      ]),
    ),
  ).toEqual([
    { id: "1", name: "Administrator" },
    { id: "2", name: undefined },
    { id: "3", name: undefined },
  ]);
});

it("rejects malformed or duplicate PMS account identities", () => {
  expect(() =>
    readPlaybackAccounts(
      envelope("Account", [{ id: "invalid", name: "Owner" }]),
    ),
  ).toThrow();
  expect(() =>
    readPlaybackAccounts(envelope("Account", [{ id: 1, name: 123 }])),
  ).toThrow();
  expect(() =>
    readPlaybackAccounts(
      envelope("Account", [
        { id: 1, name: "A" },
        { id: 1, name: "B" },
      ]),
    ),
  ).toThrow();
});

it("selects one resolution and range instead of adding overlapping rollups", () => {
  const rows = readPlaybackStatistics(
    envelope("StatisticsMedia", [
      statistic,
      { ...statistic, timespan: 0, duration: 999999 },
      { ...statistic, at: range.from - 86400 },
    ]),
    range,
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ accountId: "1", seconds: 7200, plays: 2 });
  expect(
    readPlaybackStatistics({ MediaContainer: { size: 0 } }, range),
  ).toEqual([]);
});

it.each([
  { ...statistic, duration: undefined },
  { ...statistic, duration: -1 },
  { ...statistic, count: "2" },
  { ...statistic, at: NaN },
  { ...statistic, timespan: 0 },
])(
  "rejects malformed or unavailable statistics instead of fabricating totals",
  (value) => {
    expect(() =>
      readPlaybackStatistics(envelope("StatisticsMedia", [value]), range),
    ).toThrow();
  },
);

it("rejects duplicated rollup identities but retains independent devices", () => {
  expect(() =>
    readPlaybackStatistics(
      envelope("StatisticsMedia", [statistic, statistic]),
      range,
    ),
  ).toThrow();
  expect(
    readPlaybackStatistics(
      envelope("StatisticsMedia", [statistic, { ...statistic, deviceID: 3 }]),
      range,
    ),
  ).toHaveLength(2);
});

it("does not present a truncated statistics response as a complete total", () => {
  for (const paging of [{ totalSize: 2 }, { offset: 100 }]) {
    expect(() =>
      readPlaybackStatistics(
        {
          MediaContainer: { size: 1, StatisticsMedia: [statistic], ...paging },
        },
        range,
      ),
    ).toThrow();
  }
});

it("requests native statistics with captured credentials and an explicit resolution", async () => {
  transport.mockResolvedValue({
    status: 200,
    data: envelope("StatisticsMedia", [statistic]),
  });
  await createPlaybackReportsApi(session).statistics(
    range,
    new AbortController().signal,
  );
  const [path, method, headers] = transport.mock.calls[0];
  const url = new URL(path, "http://fixture");
  expect(url.pathname).toBe("/statistics/media");
  expect(url.searchParams.get("timespan")).toBe("3");
  expect(url.searchParams.get("at>")).toBe(String(range.from));
  expect(url.searchParams.get("at<")).toBe(String(range.until - 1));
  expect(url.searchParams.has("at>=")).toBe(false);
  expect(method).toBe("GET");
  expect(headers?.["X-Plex-Token"]).toBe("captured-token");
});

it("pages native history by raw positions while searching titles across empty matching pages", async () => {
  transport.mockResolvedValueOnce({
    status: 200,
    data: {
      MediaContainer: {
        size: 100,
        offset: 0,
        totalSize: 101,
        Metadata: Array.from({ length: 100 }, (_, index) => ({
          ...history,
          historyKey: `/status/sessions/history/${index + 2}`,
          title: "Other",
        })),
      },
    },
  });
  transport.mockResolvedValueOnce({
    status: 200,
    data: {
      MediaContainer: {
        size: 1,
        offset: 100,
        totalSize: 101,
        Metadata: [history],
      },
    },
  });
  const api = createPlaybackReportsApi(session),
    signal = new AbortController().signal;
  const first = await api.history(filters, range, null, signal);
  expect(first.items).toEqual([]);
  expect(first.next?.offset).toBe(100);
  const second = await api.history(filters, range, first.next, signal);
  expect(second.items[0].title).toBe("Arrival");
  expect(second.checked).toBe(101);
  expect(second.next).toBeNull();
  for (const [path] of transport.mock.calls) {
    const url = new URL(path, "http://fixture");
    expect(url.searchParams.get("accountID")).toBe("1");
    expect(url.searchParams.get("librarySectionID")).toBe("2");
    expect(url.searchParams.get("title")).toBeNull();
    expect(url.searchParams.get("viewedAt<")).toBe(
      String(first.next!.until - 1),
    );
  }
});

it("rejects changed totals and unrelated server rows rather than mixing history pages", async () => {
  transport.mockResolvedValue({
    status: 200,
    data: {
      MediaContainer: {
        size: 1,
        offset: 100,
        totalSize: 102,
        Metadata: [history],
      },
    },
  });
  await expect(
    createPlaybackReportsApi(session).history(
      filters,
      range,
      { offset: 100, total: 101, until: range.until },
      new AbortController().signal,
    ),
  ).rejects.toBeInstanceOf(PlaybackHistoryChangedError);
  transport.mockResolvedValue({
    status: 200,
    data: envelope("Metadata", [{ ...history, accountID: 99 }]),
  });
  await expect(
    createPlaybackReportsApi(session).history(
      filters,
      range,
      null,
      new AbortController().signal,
    ),
  ).rejects.toThrow();
});

it("stops a server that repeats the same source page without offsets or totals", async () => {
  const rows = Array.from({ length: 100 }, (_, index) => ({
    ...history,
    historyKey: `/status/sessions/history/${index + 1}`,
  }));
  transport.mockResolvedValue({
    status: 200,
    data: envelope("Metadata", rows),
  });
  const api = createPlaybackReportsApi(session),
    signal = new AbortController().signal;
  const first = await api.history(filters, range, null, signal);
  await expect(
    api.history(filters, range, first.next, signal),
  ).rejects.toBeInstanceOf(PlaybackHistoryChangedError);
});

it("preserves access errors and rejects responses from an obsolete session", async () => {
  transport.mockResolvedValue({ status: 403, data: {} });
  await expect(
    createPlaybackReportsApi(session).accounts(new AbortController().signal),
  ).rejects.toBeInstanceOf(PlexRequestError);
  transport.mockImplementation(async () => {
    vi.mocked(session.assertCurrent).mockImplementation(() => {
      throw new Error("Changed session");
    });
    return {
      status: 200,
      data: envelope("Account", [{ id: 1, name: "Owner" }]),
    };
  });
  await expect(
    createPlaybackReportsApi(session).accounts(new AbortController().signal),
  ).rejects.toThrow("Changed session");
});
