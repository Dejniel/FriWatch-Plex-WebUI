import { ProxiedRequest } from "shared/api/backend";
import { PlexRequestError } from "shared/api/PlexClient";
import type { CapturedPlexSession } from "features/session/model";
import {
  createPlaybackReportsApi,
  PlaybackHistoryChangedError,
  readPlaybackAccounts,
  readPlaybackStatistics,
} from "./playbackReports";
import {
  reportRange,
  summarizePlayback,
  type ReportFilters,
} from "../model/playbackReports";

vi.mock("shared/api/backend", () => ({
  ProxiedRequest: vi.fn(),
  getBackendURL: () => "",
}));
const transport = vi.mocked(ProxiedRequest);
const snapshots = vi.spyOn(axios, "request");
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
  snapshots.mockResolvedValue({
    status: 200,
    data: { snapshot: null, rows: [] },
  });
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
  const report = await createPlaybackReportsApi(session).statisticsSource(
    range,
    new AbortController().signal,
  );
  expect(report.source).toBe("plex");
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

it.each([403, 404])(
  "estimates unavailable statistics (HTTP %s) from history and deduplicated bulk runtimes",
  async (status) => {
    transport.mockImplementation(async (path) => {
      if (path.startsWith("/statistics/media")) return { status, data: {} };
      if (path.startsWith("/status/sessions/history"))
        return {
          status: 200,
          data: envelope("Metadata", [
            history,
            { ...history, historyKey: "/status/sessions/history/2" },
            {
              ...history,
              historyKey: "/status/sessions/history/3",
              accountID: 2,
            },
            {
              ...history,
              historyKey: "/status/sessions/history/4",
              accountID: 2,
              ratingKey: "10",
            },
            {
              ...history,
              historyKey: "/status/sessions/history/5",
              accountID: 2,
              ratingKey: "11",
              duration: 30000,
            },
          ]),
        };
      if (path === "/library/metadata/9,10")
        return {
          status: 200,
          data: envelope("Metadata", [
            {
              ratingKey: "9",
              title: "Arrival",
              type: "movie",
              duration: 7200000,
            },
          ]),
        };
      throw new Error(`Unexpected request: ${path}`);
    });
    const signal = new AbortController().signal;
    const api = createPlaybackReportsApi(session);
    const report = await api.statisticsSource(range, signal);
    expect(report).toEqual({ source: "history" });
    const rows = await api.historyStatistics(range, signal);
    expect(summarizePlayback(rows)).toMatchObject({
      plays: 5,
      seconds: 21630,
      missingDurations: 1,
    });
    expect(summarizePlayback(rows, "1")).toMatchObject({
      plays: 2,
      seconds: 14400,
      missingDurations: 0,
    });
    expect(
      transport.mock.calls.filter(([path]) =>
        path.startsWith("/library/metadata/"),
      ),
    ).toHaveLength(1);
    const historyUrl = new URL(
      transport.mock.calls.find(([path]) =>
        path.startsWith("/status/sessions/history"),
      )![0],
      "http://fixture",
    );
    expect(historyUrl.searchParams.has("accountID")).toBe(false);
    for (const [, , headers, , requestSignal] of transport.mock.calls) {
      expect(headers?.["X-Plex-Token"]).toBe("captured-token");
      expect(requestSignal).toBe(signal);
    }
  },
);

it("keeps a successful empty native report without estimating from another source", async () => {
  transport.mockResolvedValue({
    status: 200,
    data: { MediaContainer: { size: 0 } },
  });
  expect(
    await createPlaybackReportsApi(session).statisticsSource(
      range,
      new AbortController().signal,
    ),
  ).toEqual({ source: "plex", rows: [], accounts: [] });
  expect(transport).toHaveBeenCalledTimes(1);
});

it("retains the native report's own account directory, including non-Home users", async () => {
  transport.mockResolvedValue({
    status: 200,
    data: {
      MediaContainer: {
        size: 1,
        StatisticsMedia: [statistic],
        Account: [{ id: 42, name: "Outside Home" }],
      },
    },
  });
  const report = await createPlaybackReportsApi(session).statisticsSource(
    range,
    new AbortController().signal,
  );
  expect(report).toMatchObject({
    accounts: [{ id: "42", name: "Outside Home" }],
  });
  expect(snapshots).not.toHaveBeenCalled();
});

const snapshot = {
  serverId: "server",
  importedAt: Date.UTC(2026, 11, 26, 12),
  historyId: 1,
  historyAt: statistic.at,
  rowCount: 1,
  accounts: [{ id: "42", name: "Outside Home" }],
};
const savedRow = {
  accountId: "42",
  deviceId: "2",
  at: statistic.at,
  timespan: 3,
  type: 1,
  plays: 0,
  seconds: 68,
};

it("uses measured saved statistics and estimates only history beyond its watermark, including same-second entries", async () => {
  snapshots.mockResolvedValue({
    status: 200,
    data: { snapshot, rows: [savedRow] },
  });
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    if (path.startsWith("/status/sessions/history"))
      return {
        status: 200,
        data: envelope("Metadata", [
          { ...history, duration: 7200000 },
          {
            ...history,
            accountID: 42,
            historyKey: "/status/sessions/history/2",
            duration: 60000,
          },
        ]),
      };
    throw new Error("Unexpected metadata resolution");
  });
  const api = createPlaybackReportsApi(session);
  const report = await api.statisticsSource(
    range,
    new AbortController().signal,
  );
  if (report.source !== "snapshot")
    throw new Error("Expected saved statistics");
  expect(report.accounts).toEqual(snapshot.accounts);
  expect(summarizePlayback(report.rows)).toMatchObject({
    seconds: 68,
    plays: 0,
  });
  const newer = await api.historyStatistics(
    range,
    new AbortController().signal,
    { id: snapshot.historyId, at: snapshot.historyAt },
  );
  expect(summarizePlayback(newer)).toMatchObject({
    seconds: 60,
    plays: 1,
  });
  const path = transport.mock.calls.find(([p]) =>
    p.startsWith("/status/sessions/history"),
  )![0];
  expect(new URL(path, "http://fixture").searchParams.get("viewedAt>")).toBe(
    String(snapshot.historyAt),
  );
  expect(snapshots.mock.calls[0][0].headers).toEqual({
    "X-Plex-Token": "captured-token",
  });
});

it("returns saved totals without waiting for newer history", async () => {
  snapshots.mockResolvedValue({
    status: 200,
    data: { snapshot, rows: [savedRow] },
  });
  transport.mockImplementation(async (path) => ({
    status: path.startsWith("/statistics/media") ? 403 : 503,
    data: {},
  }));
  const api = createPlaybackReportsApi(session);
  const report = await api.statisticsSource(
    range,
    new AbortController().signal,
  );
  expect(report).toMatchObject({ source: "snapshot", rows: [savedRow] });
  expect(transport).toHaveBeenCalledTimes(1);
});

it("does not accept a saved copy from another server", async () => {
  snapshots.mockResolvedValue({
    status: 200,
    data: { snapshot: { ...snapshot, serverId: "other" }, rows: [savedRow] },
  });
  transport.mockResolvedValue({ status: 404, data: {} });
  await expect(
    createPlaybackReportsApi(session).statisticsSource(
      range,
      new AbortController().signal,
    ),
  ).rejects.toThrow("invalid playback report");
  expect(transport).toHaveBeenCalledTimes(1);
});

it.each([
  { snapshot, rows: undefined },
  { snapshot: { ...snapshot, accounts: undefined }, rows: [savedRow] },
  { snapshot: { ...snapshot, rowCount: 2 }, rows: [savedRow, savedRow] },
  { snapshot: { ...snapshot, rowCount: 0 }, rows: [savedRow] },
])(
  "rejects incomplete or duplicated saved reports instead of publishing zero or doubled totals",
  async (payload) => {
    snapshots.mockResolvedValue({ status: 200, data: payload });
    transport.mockResolvedValue({ status: 404, data: {} });
    await expect(
      createPlaybackReportsApi(session).statisticsSource(
        range,
        new AbortController().signal,
      ),
    ).rejects.toThrow("invalid playback report");
  },
);

it.each([401, 500, 503])(
  "does not replace authentication or transient native failures (HTTP %s) with estimates",
  async (status) => {
    transport.mockResolvedValue({ status, data: {} });
    await expect(
      createPlaybackReportsApi(session).statisticsSource(
        range,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ status });
    expect(transport).toHaveBeenCalledTimes(1);
  },
);

it("does not hide malformed native statistics behind a history estimate", async () => {
  transport.mockResolvedValue({
    status: 200,
    data: envelope("StatisticsMedia", [{ ...statistic, duration: -1 }]),
  });
  await expect(
    createPlaybackReportsApi(session).statisticsSource(
      range,
      new AbortController().signal,
    ),
  ).rejects.toThrow("invalid playback report");
  expect(transport).toHaveBeenCalledTimes(1);
});

it("reads all history pages before publishing totals and rejects a changed snapshot", async () => {
  let changed = false;
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    const offset = Number(
      new URL(path, "http://fixture").searchParams.get(
        "X-Plex-Container-Start",
      ),
    );
    const rows = Array.from({ length: offset ? 1 : 100 }, (_, index) => ({
      ...history,
      historyKey: `/status/sessions/history/${offset + index + 1}`,
      duration: 60000,
    }));
    return {
      status: 200,
      data: {
        MediaContainer: {
          size: rows.length,
          offset,
          totalSize: offset && changed ? 102 : 101,
          Metadata: rows,
        },
      },
    };
  });
  const api = createPlaybackReportsApi(session);
  const report = await api.historyStatistics(
    range,
    new AbortController().signal,
  );
  expect(summarizePlayback(report)).toMatchObject({
    plays: 101,
    seconds: 6060,
    missingDurations: 0,
  });
  changed = true;
  await expect(
    api.historyStatistics(range, new AbortController().signal),
  ).rejects.toBeInstanceOf(PlaybackHistoryChangedError);
});

it("resolves distinct title runtimes in bounded batches", async () => {
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    if (path.startsWith("/status/sessions/history"))
      return {
        status: 200,
        data: envelope(
          "Metadata",
          Array.from({ length: 51 }, (_, index) => ({
            ...history,
            historyKey: `/status/sessions/history/${index + 1}`,
            ratingKey: String(index + 1),
          })),
        ),
      };
    const ids = path.split("/").at(-1)!.split(",");
    return {
      status: 200,
      data: envelope(
        "Metadata",
        ids.map((ratingKey) => ({
          ratingKey,
          title: "Film",
          type: "movie",
          duration: 60000,
        })),
      ),
    };
  });
  const report = await createPlaybackReportsApi(session).historyStatistics(
    range,
    new AbortController().signal,
  );
  expect(summarizePlayback(report)).toMatchObject({
    plays: 51,
    seconds: 3060,
    missingDurations: 0,
  });
  expect(
    transport.mock.calls
      .filter(([path]) => path.startsWith("/library/metadata/"))
      .map(([path]) => path.split("/").at(-1)!.split(",").length),
  ).toEqual([50, 1]);
});

it("rejects overlapping history pages instead of double-counting an estimate", async () => {
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    const offset = Number(
      new URL(path, "http://fixture").searchParams.get(
        "X-Plex-Container-Start",
      ),
    );
    const rows = Array.from({ length: offset ? 1 : 100 }, (_, index) => ({
      ...history,
      historyKey: `/status/sessions/history/${index + 1}`,
      duration: 60000,
    }));
    return {
      status: 200,
      data: {
        MediaContainer: {
          size: rows.length,
          offset,
          totalSize: 101,
          Metadata: rows,
        },
      },
    };
  });
  await expect(
    createPlaybackReportsApi(session).historyStatistics(
      range,
      new AbortController().signal,
    ),
  ).rejects.toBeInstanceOf(PlaybackHistoryChangedError);
});

it.each([
  { status: 404, expected: { plays: 1, seconds: 0, missingDurations: 1 } },
  { status: 503, expected: { status: 503 } },
])(
  "distinguishes deleted title runtimes from failed metadata reads (HTTP $status)",
  async ({ status, expected }) => {
    transport.mockImplementation(async (path) => {
      if (path.startsWith("/statistics/media"))
        return { status: 404, data: {} };
      if (path.startsWith("/status/sessions/history"))
        return { status: 200, data: envelope("Metadata", [history]) };
      return { status, data: {} };
    });
    const result = await createPlaybackReportsApi(session)
      .historyStatistics(range, new AbortController().signal)
      .then(
        (report) => summarizePlayback(report),
        (error) => error,
      );
    expect(result).toMatchObject(expected);
  },
);

it("cancels history estimation without publishing partial totals or reading runtimes", async () => {
  const controller = new AbortController();
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    controller.abort();
    return { status: 200, data: envelope("Metadata", [history]) };
  });
  await expect(
    createPlaybackReportsApi(session).historyStatistics(
      range,
      controller.signal,
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(transport).toHaveBeenCalledTimes(1);
});

it("rejects runtime responses after the captured profile changes", async () => {
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/statistics/media")) return { status: 404, data: {} };
    if (path.startsWith("/status/sessions/history"))
      return { status: 200, data: envelope("Metadata", [history]) };
    vi.mocked(session.assertCurrent).mockImplementation(() => {
      throw new Error("Changed session");
    });
    return {
      status: 200,
      data: envelope("Metadata", [
        { ratingKey: "9", title: "Arrival", type: "movie", duration: 7200000 },
      ]),
    };
  });
  await expect(
    createPlaybackReportsApi(session).historyStatistics(
      range,
      new AbortController().signal,
    ),
  ).rejects.toThrow("Changed session");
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
import axios from "axios";
