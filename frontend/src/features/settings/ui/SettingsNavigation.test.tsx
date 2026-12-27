import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { SettingsNavigation } from "./SettingsNavigation";

let host: HTMLDivElement, root: Root;
let compact: boolean;
const listeners = new Set<() => void>();
beforeEach(() => {
  compact = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return compact;
    },
    addEventListener: (_event: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) =>
      listeners.delete(listener),
  }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 200, 40),
  );
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function CurrentLocation() {
  const location = useLocation();
  return (
    <output>
      {location.pathname}
      {location.search}
    </output>
  );
}
async function render(canManage = true) {
  await act(async () =>
    root.render(
      <MemoryRouter
        initialEntries={["/settings/activity?tab=history&account=2"]}
      >
        <SettingsNavigation canManage={canManage} />
        <CurrentLocation />
      </MemoryRouter>,
    ),
  );
}
async function openPicker() {
  await act(async () =>
    document
      .querySelector('[role="combobox"]')!
      .dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true })),
  );
}
async function resize(value: boolean) {
  await act(async () => {
    compact = value;
    listeners.forEach((listener) => listener());
  });
}

it("marks the same current section in the desktop navigation and the mobile picker", async () => {
  await render();
  expect(document.querySelector('nav [aria-current="page"]')?.textContent).toBe(
    "Dashboard",
  );
  await resize(true);
  expect(
    document.querySelector<HTMLInputElement>('input[name="settings-section"]')
      ?.value,
  ).toBe("/settings/activity");
  await openPicker();
  await resize(false);
  expect(document.querySelector('[role="listbox"]')).toBeNull();
  expect(document.querySelector('nav [aria-current="page"]')?.textContent).toBe(
    "Dashboard",
  );
});

it("navigates from the section picker through the router without carrying report filters", async () => {
  compact = true;
  await render();
  await openPicker();
  await act(async () =>
    document
      .querySelector<HTMLElement>(
        '[role="option"][data-value="/settings/experience-playback"]',
      )!
      .click(),
  );
  expect(document.querySelector("output")?.textContent).toBe(
    "/settings/experience-playback",
  );
  expect(
    document.querySelector<HTMLInputElement>('input[name="settings-section"]')
      ?.value,
  ).toBe("/settings/experience-playback");
});

it("keeps management sections unavailable while identifying a non-manager's current live dashboard", async () => {
  await render(false);
  expect(document.querySelector('nav a[href="/settings/activity"]')).toBeNull();
  expect(document.querySelector('nav a[href="/settings/server"]')).toBeNull();
  await resize(true);
  expect(
    document.querySelector<HTMLInputElement>('input[name="settings-section"]')
      ?.value,
  ).toBe("/settings/activity");
  await openPicker();
  expect(
    document
      .querySelector('[role="option"][data-value="/settings/activity"]')
      ?.getAttribute("aria-disabled"),
  ).toBe("true");
});
