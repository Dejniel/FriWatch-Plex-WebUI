import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { focusManager, notifyManager } from "@tanstack/react-query";
import {
  AuthStorage,
  useAuthSession,
  useServerSession,
} from "features/session/model";
import { ProxiedRequest } from "shared/api/backend";
import { serverQueryClient } from "shared/api/queryClient";
import { ServerActivityScreen } from "./ServerActivityScreen";

vi.mock("shared/api/backend", () => ({
  ProxiedRequest: vi.fn(),
  getBackendURL: () => "",
}));
const transport = vi.mocked(ProxiedRequest);
const snapshots = vi.spyOn(axios, "request");
const stamp = Date.UTC(2026, 11, 26) / 1000;
const statistic = {
  accountID: 1,
  deviceID: 1,
  at: stamp,
  timespan: 3,
  metadataType: 1,
  count: 1,
  duration: 3600,
};
const history = {
  historyKey: "/status/sessions/history/1",
  accountID: 2,
  viewedAt: stamp,
  title: "Arrival",
  type: "movie",
  ratingKey: "9",
  librarySectionID: "1",
};
const response = (field: string, rows: unknown[]) => ({
  status: 200,
  data: { MediaContainer: { size: rows.length, [field]: rows } },
});
let host: HTMLDivElement, root: Root;
function Location() {
  return <output aria-label="Current URL">{useLocation().search}</output>;
}
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const click = (label: string) =>
  act(async () => {
    const button = [
      ...document.querySelectorAll<HTMLButtonElement>("button"),
    ].find((button) => button.textContent === label)!;
    button.click();
  });
async function render(search = "") {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[`/settings/activity${search}`]}>
        <ServerActivityScreen />
        <Location />
      </MemoryRouter>,
    ),
  );
  await flush();
}
beforeAll(() => notifyManager.setScheduler(queueMicrotask));
afterAll(() =>
  notifyManager.setScheduler((callback) => setTimeout(callback, 0)),
);
beforeEach(() => {
  vi.resetAllMocks();
  snapshots.mockImplementation(async (config) => ({
    status: 200,
    data: config.url?.includes("/rows?")
      ? { snapshot: null, rows: [] }
      : { snapshot: null, import: { state: "idle" } },
  }));
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  sessionStorage.clear();
  serverQueryClient.clear();
  AuthStorage.saveActiveSession({
    profile: null,
    accountToken: "owner",
    serverToken: "token",
  });
  useAuthSession.setState({
    status: "ready",
    revision: 1,
    activeUser: { id: 777, restricted: false } as Plex.UserData,
    ownerUser: { id: 777 } as Plex.UserData,
    activeProfile: {
      id: 777,
      title: "Owner",
      isOwner: true,
      restricted: false,
      protected: false,
    },
  });
  useServerSession.setState({
    server: { machineIdentifier: "server" } as Plex.ServerPreferences,
    canManageServer: true,
  });
  transport.mockImplementation(async (path) => {
    if (path === "/accounts")
      return response("Account", [
        { id: 1, name: "Owner" },
        { id: 2, name: "Alice" },
      ]);
    if (path.startsWith("/statistics/media"))
      return response("StatisticsMedia", [
        statistic,
        { ...statistic, accountID: 2, duration: 7200, count: 2 },
      ]);
    if (path.startsWith("/status/sessions/history"))
      return response("Metadata", [history]);
    if (path === "/library/sections")
      return response("Directory", [
        { key: "1", title: "Movies", type: "movie", uuid: "movies" },
      ]);
    throw new Error(`Unexpected request: ${path}`);
  });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  serverQueryClient.clear();
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("starts with user-hour statistics and drills into history with the same period and local account", async () => {
  await render("?period=7d&q=Old+title&library=1");
  expect(document.body.textContent).toContain("3 h");
  expect(
    document.querySelector('[aria-label="Playback by user"]')?.textContent,
  ).toContain("Alice");
  expect(
    transport.mock.calls.filter(([path]) =>
      path.startsWith("/statistics/media"),
    ),
  ).toHaveLength(1);
  await act(async () =>
    document
      .querySelector<HTMLButtonElement>(
        '[aria-label="View watch history for Alice"]',
      )!
      .click(),
  );
  await flush();
  expect(document.querySelector("output")?.textContent).toContain("period=7d");
  expect(document.querySelector("output")?.textContent).toContain("account=2");
  expect(document.querySelector("output")?.textContent).toContain(
    "tab=history",
  );
  const params = new URLSearchParams(
    document.querySelector("output")!.textContent!,
  );
  expect(params.has("q")).toBe(false);
  expect(params.has("library")).toBe(false);
  expect(params.has("query")).toBe(false);
  const [path] = transport.mock.calls.find(([path]) =>
    path.startsWith("/status/sessions/history"),
  )!;
  expect(new URL(path, "http://fixture").searchParams.get("accountID")).toBe(
    "2",
  );
  expect(
    document.querySelector('[aria-label="Playback history"]')?.textContent,
  ).toContain("Arrival");
  expect(document.querySelector('a[href*="mid=9"]')).not.toBeNull();
  await click("Statistics");
  await flush();
  expect(document.body.textContent).toContain("2 h");
  expect(
    transport.mock.calls.filter(([path]) => path === "/accounts"),
  ).toHaveLength(1);
  expect(
    transport.mock.calls.filter(([path]) =>
      path.startsWith("/statistics/media"),
    ),
  ).toHaveLength(1);
});

it("does not report an empty search before following later native history pages", async () => {
  transport.mockImplementation(async (path) => {
    if (path.startsWith("/status/sessions/history")) {
      const offset = Number(
        new URL(path, "http://fixture").searchParams.get(
          "X-Plex-Container-Start",
        ),
      );
      const rows =
        offset === 0
          ? Array.from({ length: 100 }, (_, index) => ({
              ...history,
              title: "Other",
              historyKey: `/status/sessions/history/${index + 2}`,
            }))
          : [history];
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
    }
    if (path === "/accounts")
      return response("Account", [{ id: 2, name: "Alice" }]);
    return response("Directory", []);
  });
  await render("?tab=history&account=2&q=Arrival");
  await act(async () =>
    document
      .querySelector('form[aria-label="Playback report filters"]')!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
  );
  const params = new URLSearchParams(
    document.querySelector("output")!.textContent!,
  );
  expect(params.get("q")).toBe("Arrival");
  expect(params.get("account")).toBe("2");
  expect(params.has("query")).toBe(false);
  for (let index = 0; index < 3; index++) await flush();
  expect(document.body.textContent).toContain("Arrival");
  expect(document.body.textContent).toContain("101 records checked");
  expect(document.body.textContent).not.toContain("No playback history");
  expect(
    transport.mock.calls.filter(([path]) =>
      path.startsWith("/status/sessions/history"),
    ),
  ).toHaveLength(2);
});

it("shows denied statistics as unavailable rather than a zero-hour success", async () => {
  transport.mockImplementation(async (path) =>
    path === "/accounts" ? response("Account", []) : { status: 403, data: {} },
  );
  await render();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain(
    "Plex denied access",
  );
  expect(document.body.textContent).not.toContain("0 h");
  expect(document.body.textContent).not.toContain("No playback statistics");
});

it("keeps unnamed PMS accounts usable in the user filter and ranking", async () => {
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) =>
    args[0] === "/accounts"
      ? response("Account", [
          { id: 1, name: "Owner" },
          { id: 2, name: "" },
        ])
      : normal(...args),
  );
  await render("?account=2");
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(
    document.querySelector(
      '[aria-label="View watch history for Unknown user · #2"]',
    ),
  ).not.toBeNull();
  expect(
    [...document.querySelectorAll('[role="combobox"]')].some(
      (select) => select.textContent === "Unknown user · #2",
    ),
  ).toBe(true);
});

it("loads the non-Home account directory before a full history estimate finishes", async () => {
  let release!: (value: unknown) => void;
  const waiting = new Promise((resolve) => {
    release = resolve;
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0] === "/accounts")
      return response("Account", [
        { id: 1, name: "Owner" },
        { id: 42, name: "Outside Home" },
        { id: 3, name: "" },
      ]);
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return (await waiting) as { status: number; data: unknown };
    return normal(...args);
  });
  try {
    await render("?account=42");
    await flush();
    expect(
      [...document.querySelectorAll('[role="combobox"]')].some(
        (select) => select.textContent === "Outside Home",
      ),
    ).toBe(true);
    expect(
      document.querySelector('[aria-label="Loading playback statistics"]'),
    ).not.toBeNull();
    expect(document.body.textContent).not.toContain("Unknown user · #3");
  } finally {
    release(response("Metadata", []));
    await flush();
  }
});

it.each([false, true])(
  "keeps measured partial time for a non-Home account with newer unknown runtimes: %s",
  async (missingRuntime) => {
    const snapshot = {
      serverId: "server",
      importedAt: 0,
      historyId: 1,
      historyAt: stamp,
      rowCount: 1,
      accounts: [{ id: "42", name: "Former user" }],
    };
    snapshots.mockImplementation(async (config) => ({
      status: 200,
      data: config.url?.includes("/rows?")
        ? {
            snapshot,
            rows: [
              {
                accountId: "42",
                deviceId: "1",
                at: stamp,
                timespan: 3,
                type: 1,
                plays: 0,
                seconds: 68,
              },
            ],
          }
        : { snapshot, import: { state: "idle" } },
    }));
    const normal = transport.getMockImplementation()!;
    transport.mockImplementation(async (...args) => {
      if (
        args[0].startsWith("/statistics/media") ||
        args[0].startsWith("/library/metadata/")
      )
        return { status: 404, data: {} };
      if (missingRuntime && args[0].startsWith("/status/sessions/history"))
        return response("Metadata", [
          {
            ...history,
            accountID: 42,
            historyKey: "/status/sessions/history/2",
          },
        ]);
      return normal(...args);
    });
    await render("?account=42");
    await flush();
    expect(document.body.textContent).toContain("Saved copy from");
    expect(document.body.textContent).toContain("Refresh saved statistics");
    const ranking = document.querySelector('[aria-label="Playback by user"]')!;
    expect(ranking.textContent).toContain("Former user");
    expect(ranking.textContent).toContain("<0.1");
    expect(ranking.textContent).not.toContain("—");
    expect(
      document.body.textContent?.includes(
        "Runtime unavailable for 1 of 1 history entries",
      ),
    ).toBe(missingRuntime);
    expect(ranking.textContent?.includes("1 without runtime")).toBe(
      missingRuntime,
    );
  },
);

it("hides database import when the native statistics API is available", async () => {
  await render();
  expect(document.body.textContent).not.toContain("Download Plex statistics");
  expect(document.body.textContent).not.toContain("Refresh saved statistics");
});

it("does not flash import controls or read saved state while native availability is pending", async () => {
  let release!: (response: unknown) => void;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) =>
    args[0].startsWith("/statistics/media")
      ? ((await pending) as { status: number; data: unknown })
      : normal(...args),
  );
  try {
    await render();
    expect(document.body.textContent).not.toContain("Download Plex statistics");
    expect(snapshots).not.toHaveBeenCalled();
    release(response("StatisticsMedia", [statistic]));
    await flush();
    expect(document.body.textContent).toContain("Playback hours");
    expect(snapshots).not.toHaveBeenCalled();
  } finally {
    release(response("StatisticsMedia", []));
    await flush();
  }
});

it("shows a saved report during slow history/status reads and retries history independently", async () => {
  const snapshot = {
    serverId: "server",
    importedAt: Date.UTC(2026, 11, 27, 11),
    historyId: 1,
    historyAt: stamp,
    rowCount: 1,
    accounts: [{ id: "42", name: "Outside Home" }],
  };
  const row = {
    accountId: "42",
    deviceId: "1",
    at: stamp,
    timespan: 3,
    type: 1,
    plays: 0,
    seconds: 68,
  };
  let releaseHistory!: (value: unknown) => void,
    releaseStatus!: (value: unknown) => void,
    historyReads = 0;
  const waitingHistory = new Promise((resolve) => {
    releaseHistory = resolve;
  });
  const waitingStatus = new Promise((resolve) => {
    releaseStatus = resolve;
  });
  snapshots.mockImplementation(async (config) =>
    config.url?.includes("/rows?")
      ? { status: 200, data: { snapshot, rows: [row] } }
      : ((await waitingStatus) as { status: number; data: unknown }),
  );
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history")) {
      historyReads++;
      return historyReads === 1
        ? ((await waitingHistory) as { status: number; data: unknown })
        : response("Metadata", []);
    }
    return normal(...args);
  });
  try {
    await render("?account=42");
    await flush();
    expect(
      document.querySelector('[aria-label="Playback by user"]')?.textContent,
    ).toContain("Outside Home");
    expect(document.body.textContent).toContain("Refresh saved statistics");
    expect(document.body.textContent).not.toContain("Download Plex statistics");
    expect(
      document.querySelector('[aria-label="Loading newer watch history"]'),
    ).not.toBeNull();
    releaseHistory({ status: 503, data: {} });
    await flush();
    expect(
      document.querySelector('[aria-label="Playback by user"]'),
    ).not.toBeNull();
    expect(document.body.textContent).toContain("503");
    await click("Retry history");
    await flush();
    expect(historyReads).toBe(2);
    expect(
      transport.mock.calls.filter(([path]) =>
        path.startsWith("/statistics/media"),
      ),
    ).toHaveLength(1);
    expect(
      snapshots.mock.calls.filter(([config]) => config.url?.includes("/rows?")),
    ).toHaveLength(1);
    expect(document.body.textContent).not.toContain("503");
  } finally {
    releaseHistory(response("Metadata", []));
    releaseStatus({
      status: 200,
      data: { snapshot, import: { state: "idle" } },
    });
    await flush();
  }
});

it("cancels the estimate when leaving statistics without cancelling the new history view", async () => {
  const normal = transport.getMockImplementation()!;
  let firstSignal: AbortSignal | undefined,
    historyReads = 0;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history")) {
      historyReads++;
      if (historyReads === 1) {
        firstSignal = args[4];
        return await new Promise((_, reject) =>
          firstSignal!.addEventListener(
            "abort",
            () => reject(new DOMException("Cancelled", "AbortError")),
            { once: true },
          ),
        );
      }
      return response("Metadata", []);
    }
    return normal(...args);
  });
  await render();
  await flush();
  expect(firstSignal?.aborted).toBe(false);
  await click("Watch history");
  await flush();
  expect(firstSignal?.aborted).toBe(true);
  expect(historyReads).toBe(2);
  expect(document.body.textContent).toContain(
    "No playback history for this selection.",
  );
});

it.each([false, true])(
  "drops obsolete estimates and errors when the native API becomes available, history error: %s",
  async (historyError) => {
    let native = false;
    const normal = transport.getMockImplementation()!;
    transport.mockImplementation(async (...args) => {
      if (args[0].startsWith("/statistics/media"))
        return native
          ? response("StatisticsMedia", [statistic])
          : { status: 404, data: {} };
      if (args[0].startsWith("/status/sessions/history"))
        return historyError
          ? { status: 503, data: {} }
          : response("Metadata", [{ ...history, duration: 7200000 }]);
      return normal(...args);
    });
    await render();
    await flush();
    expect(document.body.textContent).toContain(historyError ? "503" : "≈ 2 h");
    native = true;
    await act(async () => {
      await serverQueryClient.invalidateQueries({
        predicate: (query) => query.queryKey.includes("statistics"),
      });
    });
    await flush();
    expect(document.body.textContent).toContain("Playback hours");
    expect(document.body.textContent).not.toContain("503");
    expect(document.body.textContent).not.toContain("Download Plex statistics");
    expect(document.body.textContent).not.toContain("h estimated");
    expect(
      document.querySelector('section[aria-label="Playback hours"]')
        ?.textContent,
    ).toBe("Playback hours1 h");
  },
);

it("imports once, polls the job and replaces estimates with the saved report", async () => {
  let requested = false,
    imported = false,
    writes = 0;
  const snapshot = {
    serverId: "server",
    importedAt: Date.UTC(2026, 11, 27, 11),
    historyId: 1,
    historyAt: stamp,
    rowCount: 1,
    accounts: [{ id: "42", name: "Outside Home" }],
  };
  snapshots.mockImplementation(async (config) => {
    if (config.method === "POST") {
      requested = true;
      writes++;
      return {
        status: 202,
        data: { snapshot: null, import: { state: "running" } },
      };
    }
    if (config.url?.includes("/rows?"))
      return {
        status: 200,
        data: imported
          ? {
              snapshot,
              rows: [
                {
                  accountId: "42",
                  deviceId: "1",
                  at: stamp,
                  timespan: 3,
                  type: 1,
                  plays: 0,
                  seconds: 68,
                },
              ],
            }
          : { snapshot: null, rows: [] },
      };
    if (requested) imported = true;
    return {
      status: 200,
      data: { snapshot: imported ? snapshot : null, import: { state: "idle" } },
    };
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0] === "/accounts")
      return response("Account", [
        { id: 1, name: "Owner" },
        { id: 2, name: "Alice" },
        { id: 42, name: imported ? "Outside Home" : "Old name" },
      ]);
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return response("Metadata", [{ ...history, duration: 3600000 }]);
    return normal(...args);
  });
  await render();
  expect(document.body.textContent).toContain("Estimated from watch history");
  await click("Download Plex statistics");
  await flush();
  expect(
    document.querySelector('[aria-label="Importing Plex statistics"]'),
  ).not.toBeNull();
  expect(
    [...document.querySelectorAll("button")].find(
      (button) => button.textContent === "Importing statistics…",
    )?.disabled,
  ).toBe(true);
  await act(async () => {
    await serverQueryClient.invalidateQueries({
      predicate: (query) => query.queryKey.includes("snapshot"),
    });
  });
  await flush();
  expect(writes).toBe(1);
  expect(document.body.textContent).toContain("Refresh saved statistics");
  expect(document.body.textContent).toContain("Outside Home");
  expect(document.body.textContent).not.toContain(
    "Estimated from watch history",
  );
  expect(
    transport.mock.calls.filter(([path]) =>
      path.startsWith("/statistics/media"),
    ),
  ).toHaveLength(2);
});

it("keeps an import acknowledgement when an older status read arrives late", async () => {
  let release!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  snapshots.mockImplementation(async (config) => {
    if (config.method === "POST")
      return {
        status: 202,
        data: { snapshot: null, import: { state: "running" } },
      };
    if (config.url?.includes("/rows?"))
      return { status: 200, data: { snapshot: null, rows: [] } };
    return (await pending) as { status: number; data: unknown };
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return response("Metadata", []);
    return normal(...args);
  });
  try {
    await render();
    await flush();
    await click("Download Plex statistics");
    await flush();
    release({
      status: 200,
      data: { snapshot: null, import: { state: "idle" } },
    });
    await flush();
    expect(
      document.querySelector('[aria-label="Importing Plex statistics"]'),
    ).not.toBeNull();
    expect(
      snapshots.mock.calls.filter(([config]) => config.method === "POST"),
    ).toHaveLength(1);
  } finally {
    release({
      status: 200,
      data: { snapshot: null, import: { state: "idle" } },
    });
    await flush();
  }
});

it("reconciles an uncertain import response without submitting it again", async () => {
  let requested = false;
  snapshots.mockImplementation(async (config) => {
    if (config.method === "POST") {
      requested = true;
      return { status: 503, data: { error: "Import confirmation was lost" } };
    }
    if (config.url?.includes("/rows?"))
      return { status: 200, data: { snapshot: null, rows: [] } };
    return {
      status: 200,
      data: {
        snapshot: null,
        import: { state: requested ? "running" : "idle" },
      },
    };
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return response("Metadata", []);
    return normal(...args);
  });
  await render();
  await flush();
  await click("Download Plex statistics");
  await flush();
  await flush();
  expect(
    document.querySelector('[aria-label="Importing Plex statistics"]'),
  ).not.toBeNull();
  expect(document.body.textContent).not.toContain(
    "Import confirmation was lost",
  );
  expect(
    snapshots.mock.calls.filter(([config]) => config.method === "POST"),
  ).toHaveLength(1);
});

it("refreshes a completed import after a lost acknowledgement and a cancelled initial status read", async () => {
  let requested = false;
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const snapshot = {
    serverId: "server",
    importedAt: Date.now(),
    historyId: 1,
    historyAt: stamp,
    rowCount: 1,
    accounts: [{ id: "2", name: "Alice" }],
  };
  snapshots.mockImplementation(async (config) => {
    if (config.method === "POST") {
      requested = true;
      return { status: 503, data: { error: "Import confirmation was lost" } };
    }
    if (config.url?.includes("/rows?"))
      return {
        status: 200,
        data: requested
          ? {
              snapshot,
              rows: [
                {
                  accountId: "2",
                  deviceId: "1",
                  at: stamp,
                  timespan: 3,
                  type: 1,
                  plays: 1,
                  seconds: 7200,
                },
              ],
            }
          : { snapshot: null, rows: [] },
      };
    if (!requested) await pending;
    return {
      status: 200,
      data: { snapshot, import: { state: "idle" } },
    };
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return response("Metadata", []);
    return normal(...args);
  });
  try {
    await render();
    await click("Download Plex statistics");
    await flush();
    await flush();
    expect(document.body.textContent).toContain("Saved copy from");
    expect(document.body.textContent).toContain("2 h");
    expect(document.body.textContent).not.toContain(
      "Import confirmation was lost",
    );
    expect(
      snapshots.mock.calls.filter(([config]) => config.method === "POST"),
    ).toHaveLength(1);
  } finally {
    release();
    await flush();
  }
});

it("updates the whole saved report from API history automatically and replaces estimates after import", async () => {
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
  focusManager.setFocused(true);
  let added = false,
    requested = false,
    imported = false;
  const saved = {
    serverId: "server",
    importedAt: Date.now() - 3_600_000,
    historyId: 1,
    historyAt: stamp,
    rowCount: 1,
    accounts: [
      { id: "1", name: "Owner" },
      { id: "2", name: "Alice" },
    ],
  };
  const completed = {
    ...saved,
    importedAt: Date.now(),
    historyId: 3,
    historyAt: stamp + 7200,
    rowCount: 2,
  };
  const measured = {
    accountId: "1",
    deviceId: "1",
    at: stamp,
    timespan: 3,
    type: 1,
    plays: 1,
    seconds: 3600,
  };
  snapshots.mockImplementation(async (config) => {
    if (config.method === "POST") {
      requested = true;
      return {
        status: 202,
        data: { snapshot: saved, import: { state: "running" } },
      };
    }
    if (config.url?.includes("/rows?"))
      return {
        status: 200,
        data: {
          snapshot: imported ? completed : saved,
          rows: imported
            ? [
                { ...measured, plays: 2, seconds: 4500 },
                { ...measured, accountId: "2", seconds: 4500 },
              ]
            : [measured],
        },
      };
    if (requested) imported = true;
    return {
      status: 200,
      data: {
        snapshot: imported ? completed : saved,
        import: { state: "idle" },
      },
    };
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history")) {
      const params = new URL(args[0], "http://fixture").searchParams;
      const entries = [
        { ...history, accountID: 1, duration: 3600000 },
        ...(added
          ? [
              {
                ...history,
                historyKey: "/status/sessions/history/2",
                accountID: 1,
                viewedAt: stamp + 3600,
                duration: 1800000,
              },
              {
                ...history,
                historyKey: "/status/sessions/history/3",
                viewedAt: stamp + 7200,
                duration: 7200000,
              },
            ]
          : []),
      ].filter(
        (entry) =>
          entry.viewedAt >= Number(params.get("viewedAt>")) &&
          entry.viewedAt <= Number(params.get("viewedAt<")) &&
          (!params.get("accountID") ||
            String(entry.accountID) === params.get("accountID")),
      );
      return response("Metadata", entries);
    }
    return normal(...args);
  });
  const metric = (label: string) =>
    document.querySelector(`section[aria-label="${label}"]`)!.textContent;
  try {
    await render();
    expect(metric("Playback hours")).toContain("1 h");
    expect(document.body.textContent).not.toContain(
      "Includes watch history estimates",
    );
    added = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_001);
    });
    await flush();
    expect(metric("Playback hours")).toContain("≈ 3.5 h");
    expect(metric("Playback hours")).toContain("2.5 h estimated");
    expect(metric("Plays")).toContain("2 from newer watch history");
    expect(metric("Active users")).toContain("2");
    const ranking = document.querySelector('[aria-label="Playback by user"]')!;
    const rows = [...ranking.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("Alice");
    expect(rows[0].textContent).toContain("2 h estimated");
    expect(rows[1].textContent).toContain("≈ 1.5");
    expect(
      document.querySelector(
        '[aria-label="Playback hours over time"] [role="listitem"][aria-label*="1 h measured, 2.5 h estimated"]',
      ),
    ).not.toBeNull();
    expect(
      snapshots.mock.calls.filter(([config]) => config.method === "POST"),
    ).toHaveLength(0);
    await click("Refresh saved statistics");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2001);
    });
    await flush();
    expect(metric("Playback hours")).toContain("2.5 h");
    expect(metric("Playback hours")).not.toContain("≈");
    expect(document.body.textContent).not.toContain(
      "Includes watch history estimates",
    );
    expect(ranking.textContent).not.toContain("h estimated");
    expect(
      snapshots.mock.calls.filter(([config]) => config.method === "POST"),
    ).toHaveLength(1);
  } finally {
    focusManager.setFocused(undefined);
  }
});

it("shows clearly labelled history estimates when native statistics are unavailable", async () => {
  useServerSession.setState({
    server: {
      machineIdentifier: "server",
      myPlexSubscription: false,
    } as Plex.ServerPreferences,
  });
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (args[0].startsWith("/statistics/media"))
      return { status: 404, data: {} };
    if (args[0].startsWith("/status/sessions/history"))
      return response("Metadata", [{ ...history, duration: 3600000 }]);
    return normal(...args);
  });
  await render("?account=2");
  expect(document.body.textContent).toContain("Estimated from watch history");
  expect(document.body.textContent).toContain("Estimated playback hours");
  expect(document.body.textContent).toContain("1 h");
  expect(document.body.textContent).toContain("not measured viewing time");
  expect(document.body.textContent).not.toContain("Plex Pass");
  expect(
    document.querySelector('[aria-label="Estimated playback hours over time"]'),
  ).not.toBeNull();
  expect(
    document.querySelector('[aria-label="View watch history for Alice"]'),
  ).not.toBeNull();
  await click("Watch history");
  await flush();
  await click("Statistics");
  await flush();
  expect(document.body.textContent).toContain("1 h");
  expect(
    transport.mock.calls.filter(([path]) =>
      path.startsWith("/statistics/media"),
    ),
  ).toHaveLength(1);
});

it("counts plays with unavailable runtimes without presenting unknown hours as zero", async () => {
  const normal = transport.getMockImplementation()!;
  transport.mockImplementation(async (...args) => {
    if (
      args[0].startsWith("/statistics/media") ||
      args[0].startsWith("/library/metadata/")
    )
      return { status: 404, data: {} };
    return normal(...args);
  });
  await render();
  expect(document.body.textContent).toContain("Estimated from watch history");
  expect(document.body.textContent).toContain(
    "Runtime unavailable for 1 of 1 history entries",
  );
  expect(document.body.textContent).not.toContain("0 h");
  expect(document.body.textContent).not.toContain("No playback statistics");
  expect(
    document.querySelector('[aria-label="Estimated playback hours over time"]'),
  ).toBeNull();
  expect(
    document.querySelector('[aria-label="Playback by user"]')?.textContent,
  ).toContain("Alice");
});

it("shows reports supplied by Plex even when its subscription flag is false", async () => {
  useServerSession.setState({
    server: {
      machineIdentifier: "server",
      myPlexSubscription: false,
    } as Plex.ServerPreferences,
  });
  await render();
  expect(document.body.textContent).toContain("3 h");
  expect(document.body.textContent).not.toContain("Plex Pass");
});

it("makes no report requests for a non-manager even on a direct history URL", async () => {
  useServerSession.setState({ canManageServer: false });
  await render("?tab=history&account=1");
  expect(transport).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain(
    "Server administration permission is required",
  );
});

it("removes reports immediately when permissions/profile change and ignores the old response", async () => {
  let finish!: (value: ReturnType<typeof response>) => void;
  transport.mockImplementation(async (path) =>
    path === "/accounts"
      ? response("Account", [{ id: 1, name: "Owner" }])
      : new Promise((resolve) => {
          finish = resolve;
        }),
  );
  await render();
  await act(async () => {
    useAuthSession.setState({
      revision: 2,
      activeUser: { id: 888, restricted: true } as Plex.UserData,
    });
    useServerSession.setState({ canManageServer: false });
  });
  await act(async () => finish(response("StatisticsMedia", [statistic])));
  await flush();
  expect(document.body.textContent).not.toContain("Playback hours");
  expect(document.body.textContent).toContain(
    "Server administration permission is required",
  );
});
import axios from "axios";
