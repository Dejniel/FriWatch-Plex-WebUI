import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import AppRoutes from "./AppRoutes";

vi.mock("./shell/AppBar", () => ({ default: () => <nav>App bar</nav> }));
vi.mock("./library/LibraryBrowse", () => ({ default: () => <h1>Library</h1> }));
vi.mock("features/home/public", () => ({ HomeScreen: () => <h1>Home</h1> }));
vi.mock("features/library/public", () => ({
  CatalogItemScreen: () => <h1>Album</h1>,
}));
vi.mock("features/music/public", () => ({ MusicPlayer: () => null }));
vi.mock("features/watchlist/routes", () => ({
  WatchlistView: () => <h1>Watchlist</h1>,
}));
vi.mock("features/media-lists/routes", () => ({
  MediaListsView: () => <h1>Lists</h1>,
}));
vi.mock("features/media-lists/public", () => ({
  MediaListActionDialog: () => null,
}));
vi.mock("features/media-actions/public", () => ({
  MediaActionDialogHost: () => null,
}));
vi.mock("features/search/public", () => ({
  SearchScreen: () => <h1>Search</h1>,
}));
vi.mock("features/settings/public", () => ({
  SettingsScreen: () => <h1>Settings</h1>,
}));
vi.mock("features/playback/public", () => ({
  PlaybackScreen: () => <h1>Player</h1>,
}));
vi.mock("features/watch-together/public", () => ({
  WaitingRoomScreen: () => <h1>Waiting room</h1>,
}));

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});
async function render(path: string) {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>,
    ),
  );
}

it.each(["/missing", "/browse/1/item/2/extra", "/watch/2/extra"])(
  "shows recovery instead of an empty page for %s",
  async (path) => {
    await render(path);
    expect(host.querySelector("main h1")?.textContent).toBe("Page not found");
    expect(host.querySelector("nav")?.textContent).toBe("App bar");
    await act(async () =>
      host.querySelector<HTMLAnchorElement>('main a[href="/"]')!.click(),
    );
    expect(host.querySelector("main h1")?.textContent).toBe("Home");
  },
);

it.each([
  ["/", "Home"],
  ["/browse/1", "Library"],
  ["/browse/1/item/2", "Album"],
  ["/watch/2", "Player"],
  ["/settings/account", "Settings"],
])("keeps existing routes available at %s", async (path, title) => {
  await render(path);
  expect(host.querySelector("main h1")?.textContent).toBe(title);
});

it("keeps the legacy activity redirect ahead of the unknown-route fallback", async () => {
  await render("/activity");
  expect(host.querySelector("main h1")?.textContent).toBe("Settings");
});
