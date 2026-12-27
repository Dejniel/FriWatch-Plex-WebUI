import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { notifyManager } from "@tanstack/react-query";
import { PlexRequestError } from "shared/api/PlexClient";
import { serverQueryClient } from "shared/api/queryClient";
import { getLibraryDirectory } from "../api/libraryDirectories";
import { libraryDirectoryQueryOptions } from "../model/libraryDirectories";
import LibraryScreen from "./LibraryScreen";

const scope = { serverId: "server", profileKey: "owner" };
vi.mock("features/session/model", async (original) => ({
  ...(await original<typeof import("features/session/model")>()),
  useActiveServerScope: () => scope,
}));
vi.mock("../api/libraryDirectories", () => ({ getLibraryDirectory: vi.fn() }));
vi.mock("features/media-actions/public", () => ({
  ActionableMediaCard: ({ item }: { item: { title: string } }) => (
    <span>{item.title}</span>
  ),
}));
vi.mock("react-intersection-observer", () => ({
  useInView: () => ({ inView: true, ref: () => {} }),
}));
vi.mock("./LibrarySortDropDown", async (original) => ({
  ...(await original<typeof import("./LibrarySortDropDown")>()),
  default: () => <span>Sort control</span>,
}));

const key = "/library/sections/1/all";
const empty = { size: 0, Metadata: [] };
let host: HTMLDivElement, root: Root;
beforeAll(() => notifyManager.setScheduler(queueMicrotask));
afterAll(() =>
  notifyManager.setScheduler((callback) => setTimeout(callback, 0)),
);
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  serverQueryClient.clear();
  localStorage.clear();
  vi.mocked(getLibraryDirectory).mockResolvedValue(empty);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  serverQueryClient.clear();
  host.remove();
  vi.unstubAllGlobals();
});
function CurrentLocation() {
  return <output>{useLocation().search}</output>;
}
async function render(params: Record<string, string>) {
  await act(async () =>
    root.render(
      <MemoryRouter
        initialEntries={[`/?${new URLSearchParams({ keep: "1", ...params })}`]}
      >
        <LibraryScreen />
        <CurrentLocation />
      </MemoryRouter>,
    ),
  );
}
const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === text,
  );

it("keeps native escapes and literal percent characters intact instead of decoding them twice", async () => {
  const nativeKey = `${key}?title=100%25&studio=A%26B&literal=100%`;
  await render({ bkey: nativeKey });
  expect(getLibraryDirectory).toHaveBeenCalledWith(
    nativeKey,
    undefined,
    expect.any(AbortSignal),
  );
  expect(document.body.textContent).toContain("No items found.");
});

const invalidLinks: Record<string, string>[] = [
  { bkey: "" },
  { bkey: "relative" },
  { bkey: key, bprops: "{" },
  { bkey: key, bprops: '{"year":null}' },
];
it.each(invalidLinks)(
  "rejects malformed links without requesting an unfiltered directory (%j)",
  async (params) => {
    await render(params);
    expect(getLibraryDirectory).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Invalid address");
    expect(button("Retry")).toBeUndefined();
    await act(async () => button("Close")!.click());
    const remaining = new URLSearchParams(
      host.querySelector("output")!.textContent!,
    );
    expect(remaining.has("bkey")).toBe(false);
    expect(remaining.has("bprops")).toBe(false);
    expect(remaining.get("keep")).toBe("1");
  },
);

it("retries a failed read and shows an explicit empty result after success", async () => {
  vi.mocked(getLibraryDirectory).mockRejectedValueOnce(
    new PlexRequestError(503, {}),
  );
  await render({ bkey: key });
  expect(document.body.textContent).toContain("Could not load this item");
  expect(document.body.textContent).not.toContain("Sort control");
  await act(async () => button("Retry")!.click());
  expect(document.body.textContent).toContain("No items found.");
  expect(document.body.textContent).toContain("Sort control");
  expect(getLibraryDirectory).toHaveBeenCalledTimes(2);
});

it.each([503, 404, 403])(
  "retains cached browse data only after transient failures (%i)",
  async (status) => {
    vi.mocked(getLibraryDirectory).mockResolvedValue({
      size: 1,
      Metadata: [{ ratingKey: "1", title: "Cached movie", type: "movie" }],
    });
    await render({ bkey: key });
    vi.mocked(getLibraryDirectory).mockRejectedValue(
      new PlexRequestError(status, {}),
    );
    await act(async () => {
      await serverQueryClient.invalidateQueries({
        queryKey: libraryDirectoryQueryOptions(scope, key).queryKey,
        exact: true,
      });
    });
    expect(document.body.textContent?.includes("Cached movie")).toBe(
      status === 503,
    );
    expect(Boolean(button("Retry"))).toBe(status === 503);
    expect(Boolean(document.querySelector('[role="alert"]'))).toBe(
      status === 503,
    );
  },
);
