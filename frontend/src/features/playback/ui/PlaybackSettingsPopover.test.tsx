import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ComponentProps } from "react";
import { DirectionalNavigationProvider } from "shared/ui/DirectionalNavigation";
import PlaybackSettingsPopover from "./PlaybackSettingsPopover";

vi.mock("../api/subtitles", () => ({ searchSubtitles: async () => [] }));
const part = { id: 3, key: "/library/parts/3/file", file: "/files/Film.mkv" };
const version = {
  mediaIndex: 0,
  partIndex: 0,
  media: { id: 2, Part: [part] },
  part,
};
const media: ComponentProps<typeof PlaybackSettingsPopover>["media"] = {
  metadata: { ratingKey: "1", type: "movie", title: "Film" },
  activeVersion: version,
  mediaVersions: [version],
  audioChoices: [],
  subtitleChoices: [],
  quality: { bitrate: -1 },
  selectQuality: async () => {},
  selectMediaVersion: async () => {},
  selectAudioTrack: async () => {},
  selectSubtitleTrack: async () => true,
  disableSubtitles: async () => {},
  downloadOnDemandSubtitle: async () => {},
  uploadSubtitleFile: async () => {},
};
let host: HTMLDivElement, anchor: HTMLButtonElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 200, 40),
  );
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(0, 0, 200, 40),
  ] as unknown as DOMRectList);
  // MUI sizes exit animations from clientHeight; jsdom otherwise makes them instant.
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(200);
  HTMLElement.prototype.scrollIntoView = vi.fn();
  host = document.createElement("div");
  anchor = document.createElement("button");
  document.body.append(anchor, host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  anchor.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function key(value: string) {
  await act(async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: value,
        bubbles: true,
        cancelable: true,
      }),
    );
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keyup", {
        key: value,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
}
async function openSearch() {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <PlaybackSettingsPopover
          open
          anchorEl={anchor}
          media={media}
          onClose={() => {}}
        />
      </DirectionalNavigationProvider>,
    ),
  );
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent === "Subtitles")!
      .click(),
  );
  await act(async () =>
    [...document.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => button.textContent?.startsWith("Find subtitles…"))!
      .click(),
  );
}

it("keeps focus on the user's chosen control when keyboard input follows mouse input", async () => {
  await openSearch();
  const search = document.querySelector<HTMLButtonElement>(
    'button[aria-label="Search subtitles"]',
  )!;
  await act(async () => search.focus());
  await key("Shift");
  expect(document.activeElement).toBe(search);
});

it("keeps navigation inside a nested select when switching to the keyboard", async () => {
  await openSearch();
  const language = document.querySelector<HTMLElement>('[role="combobox"]')!;
  await act(async () =>
    language.dispatchEvent(
      new MouseEvent("mousedown", { button: 0, bubbles: true }),
    ),
  );
  await key("ArrowDown");
  const list = document.querySelector('[role="listbox"]')!;
  expect(list.contains(document.activeElement)).toBe(true);
});

it("returns one page after selection even while the select's exit animation is running", async () => {
  await openSearch();
  const language = document.querySelector<HTMLElement>('[role="combobox"]')!;
  await act(async () =>
    language.dispatchEvent(
      new MouseEvent("mousedown", { button: 0, bubbles: true }),
    ),
  );
  await key("ArrowDown");
  await key("Enter");
  const back = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Find subtitles",
  )!;
  await act(async () => back.focus());
  await key("Escape");
  expect(
    [...document.querySelectorAll("button")].some(
      (button) => button.textContent === "None",
    ),
  ).toBe(true);
});

it("still focuses the new page when it is opened using the keyboard", async () => {
  await openSearch();
  const back = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.textContent === "Find subtitles",
  )!;
  await act(async () => back.focus());
  await key("Escape");
  expect(
    document
      .querySelector('[aria-label="Playback options"]')
      ?.contains(document.activeElement),
  ).toBe(true);
  expect(document.activeElement?.textContent).toBe("None");
});
