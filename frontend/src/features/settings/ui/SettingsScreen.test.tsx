import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import SettingsScreen from "./SettingsScreen";

vi.mock("features/session/public", () => ({ useCanManageServer: () => true }));
vi.mock("./SettingsInfo", () => ({ default: () => <h1>About</h1> }));
vi.mock("./SettingsPlayback", () => ({ default: () => <h1>Playback</h1> }));
vi.mock("./SettingsAccount", () => ({ default: () => <h1>Account</h1> }));
vi.mock("./SettingsPlexHome", () => ({ default: () => null }));
vi.mock("./SettingsSharing", () => ({ default: () => null }));
vi.mock("./SettingsLibrariesAdmin", () => ({ default: () => null }));
vi.mock("./SettingsServer", () => ({ default: () => null }));
vi.mock("features/server-activity/public", () => ({
  ServerActivityScreen: () => null,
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
function CurrentLocation() {
  return <output>{useLocation().pathname}</output>;
}
async function render(path: string) {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <CurrentLocation />
        <Routes>
          <Route path="/settings/*" element={<SettingsScreen />} />
          <Route path="/" element={<h1>Home</h1>} />
        </Routes>
      </MemoryRouter>,
    ),
  );
}

it.each(["/settings", "/settings/"])(
  "selects Account on direct entry at %s",
  async (path) => {
    await render(path);
    expect(host.querySelector("h1")?.textContent).toBe("Account");
    expect(host.querySelector("output")?.textContent).toBe("/settings/account");
  },
);

it("keeps the settings navigation while showing recovery for an unknown subsection", async () => {
  await render("/settings/not-a-section");
  expect(host.querySelector("h1")?.textContent).toBe("Page not found");
  expect(host.querySelector('nav[aria-label="Settings"]')).not.toBeNull();
  await act(async () =>
    host.querySelector<HTMLAnchorElement>('a[href="/settings/info"]')!.click(),
  );
  expect(host.querySelector("h1")?.textContent).toBe("About");
});
