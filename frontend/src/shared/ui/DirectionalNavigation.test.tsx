import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DirectionalNavigationProvider } from "./DirectionalNavigation";
import VirtualGrid from "./VirtualGrid";
import AppDialog from "./AppDialog";
import type { useVirtualGrid } from "shared/lib/useVirtualGrid";
import { installGamepad } from "shared/lib/gamepadInput.test.fixture";
import { NavigationMenu } from "./NavigationOverlay";
import { NavigationSelect, NavigationSlider } from "./NavigationWidgets";
import { MenuItem } from "@mui/material";

let host: HTMLDivElement, root: Root;
let device: ReturnType<typeof installGamepad> | undefined;
const scroll = vi.fn();
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
    function (this: HTMLElement) {
      return [this.getBoundingClientRect()] as unknown as DOMRectList;
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      const position = this.closest<HTMLElement>("[data-x]");
      return new DOMRect(
        Number(position?.dataset.x ?? 0),
        Number(position?.dataset.y ?? 0),
        80,
        40,
      );
    },
  );
  HTMLElement.prototype.scrollIntoView = scroll;
});
afterEach(async () => {
  await act(async () => root.unmount());
  device?.restore();
  device = undefined;
  host.remove();
  scroll.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const press = async (button: number) => {
  await act(async () => {
    device!.release();
    device!.press(button);
  });
};

it("activates automatic controller navigation only after input and uses the same indexed catalog", async () => {
  device = installGamepad();
  await act(async () => root.render(<ControllerCatalog />));
  expect(
    document.documentElement.dataset.directionalNavigation,
  ).toBeUndefined();
  button("Item 0").focus();
  await press(13);
  expect(document.activeElement).toBe(button("Item 3"));
  expect(document.documentElement.dataset.navigationInput).toBe("gamepad");
  window.dispatchEvent(new Event("pointerdown"));
  await act(async () => {});
  expect(
    document.documentElement.dataset.directionalNavigation,
  ).toBeUndefined();
});

function ControllerCatalog() {
  return (
    <DirectionalNavigationProvider enabled={false} gamepad="auto">
      <CatalogContent />
    </DirectionalNavigationProvider>
  );
}

it("opens the selected item's menu and closes one layer before navigating back", async () => {
  device = installGamepad();
  const back = vi.fn(),
    selected = vi.fn();
  function Item() {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    return (
      <DirectionalNavigationProvider
        enabled={false}
        gamepad="auto"
        onBack={back}
      >
        <div data-nav-item="">
          <button>Movie</button>
          <button
            data-nav-context=""
            onClick={(event) => setAnchor(event.currentTarget)}
          >
            Actions
          </button>
        </div>
        <NavigationMenu
          open={Boolean(anchor)}
          anchorEl={anchor}
          onClose={() => setAnchor(null)}
        >
          <MenuItem disabled>Unavailable</MenuItem>
          <MenuItem onClick={selected}>First action</MenuItem>
          <MenuItem>Second action</MenuItem>
        </NavigationMenu>
      </DirectionalNavigationProvider>
    );
  }
  await act(async () => root.render(<Item />));
  button("Movie").focus();
  await press(2);
  expect(document.querySelector('[role="menu"]')).not.toBeNull();
  await press(13);
  expect(document.activeElement?.textContent).toBe("Second action");
  await press(12);
  await press(0);
  expect(selected).toHaveBeenCalledOnce();
  await press(1);
  expect(back).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(button("Movie"));
  await press(1);
  expect(back).toHaveBeenCalledOnce();
});

it.each(["keyboard", "gamepad"])(
  "opens selects, changes values and operates sliders through their existing callbacks using %s",
  async (source) => {
    if (source === "gamepad") device = installGamepad();
    const command = (button: number, keyboard: string) =>
      source === "gamepad" ? press(button) : key(keyboard);
    const committed = vi.fn();
    function Controls() {
      const [choice, setChoice] = useState("one"),
        [volume, setVolume] = useState(20);
      return (
        <DirectionalNavigationProvider
          enabled={source === "keyboard"}
          gamepad={source === "gamepad" ? "on" : "off"}
        >
          <NavigationSelect
            value={choice}
            onChange={(event) => setChoice(event.target.value)}
            inputProps={{ "aria-label": "Choice" }}
          >
            <MenuItem value="one">One</MenuItem>
            <MenuItem value="two">Two</MenuItem>
          </NavigationSelect>
          <NavigationSlider
            aria-label="Volume"
            value={volume}
            min={0}
            max={100}
            step={5}
            onChange={(_event, value) => setVolume(value as number)}
            onChangeCommitted={committed}
          />
        </DirectionalNavigationProvider>
      );
    }
    await act(async () => root.render(<Controls />));
    host.querySelector<HTMLElement>('[role="combobox"]')!.focus();
    await command(0, "Enter");
    await command(13, "ArrowDown");
    await command(0, "Enter");
    expect(host.querySelector('[role="combobox"]')?.textContent).toBe("Two");
    host.querySelector<HTMLInputElement>('input[type="range"]')!.focus();
    await command(15, "ArrowRight");
    expect(
      host.querySelector('input[type="range"]')?.getAttribute("value"),
    ).toBe("25");
    expect(committed).toHaveBeenCalledOnce();
  },
);

it("disables controller polling when the preference is off", async () => {
  device = installGamepad();
  const action = vi.fn();
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled={false} gamepad="off">
        <button onClick={action}>Action</button>
      </DirectionalNavigationProvider>,
    ),
  );
  button("Action").focus();
  await press(0);
  expect(action).not.toHaveBeenCalled();
  expect(device.frames.size).toBe(0);
});

it("routes controller Back through a dialog's modal root and restores its opener", async () => {
  device = installGamepad();
  const back = vi.fn();
  function Details() {
    const [open, setOpen] = useState(false);
    return (
      <DirectionalNavigationProvider
        enabled={false}
        gamepad="auto"
        onBack={back}
      >
        <button onClick={() => setOpen(true)}>Open details</button>
        <AppDialog open={open} title="Details" onClose={() => setOpen(false)}>
          <button autoFocus>Play</button>
        </AppDialog>
      </DirectionalNavigationProvider>
    );
  }
  await act(async () => root.render(<Details />));
  const trigger = button("Open details");
  trigger.focus();
  await press(0);
  expect(document.querySelector('[aria-modal="true"]')).not.toBeNull();
  await press(1);
  expect(document.activeElement).toBe(trigger);
  expect(back).not.toHaveBeenCalled();
});
async function key(key: string) {
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    ),
  );
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true }),
    ),
  );
}
const button = (text: string) =>
  Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
    (element) => element.textContent === text,
  )!;

it("opens card actions with Space without activating an option on keyup or repeating a held key", async () => {
  const opened = vi.fn(),
    selected = vi.fn(),
    repeated = vi.fn();
  function Movie() {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    return (
      <DirectionalNavigationProvider enabled>
        <div data-nav-item="">
          <a data-nav-primary="" href="#details">
            Movie
          </a>
          <button
            data-nav-context=""
            onClick={(event) => {
              opened();
              setAnchor(event.currentTarget);
            }}
          >
            Actions
          </button>
        </div>
        <NavigationMenu
          open={Boolean(anchor)}
          anchorEl={anchor}
          onClose={() => setAnchor(null)}
        >
          <MenuItem onClick={selected} onKeyDown={repeated}>
            Play
          </MenuItem>
        </NavigationMenu>
      </DirectionalNavigationProvider>
    );
  }
  await act(async () => root.render(<Movie />));
  const movie = host.querySelector("a")!;
  movie.focus();
  await act(async () =>
    movie.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: " ",
        repeat: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keyup", { key: " ", bubbles: true, cancelable: true }),
    ),
  );
  expect(opened).toHaveBeenCalledOnce();
  expect(selected).not.toHaveBeenCalled();
  expect(repeated).not.toHaveBeenCalled();
  await key("Enter");
  expect(selected).toHaveBeenCalledOnce();
});

it("leaves ordinary button Space activation to the browser, including card actions", async () => {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <div data-nav-item="">
          <button>Play</button>
          <button data-nav-context="">Actions</button>
        </div>
      </DirectionalNavigationProvider>,
    ),
  );
  const play = button("Play");
  play.focus();
  const down = new KeyboardEvent("keydown", {
    key: " ",
    bubbles: true,
    cancelable: true,
  });
  play.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(false);
});

it("moves by screen position, skips disabled controls, and is opt-in", async () => {
  const content = (
    <>
      <button data-x="0">One</button>
      <button data-x="200">Three</button>
      <button data-x="100" disabled>
        Disabled
      </button>
      <button data-x="100">Two</button>
    </>
  );
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled={false}>
        {content}
      </DirectionalNavigationProvider>,
    ),
  );
  button("One").focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("One"));
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        {content}
      </DirectionalNavigationProvider>,
    ),
  );
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Two"));
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Three"));
  expect(scroll).toHaveBeenCalled();
});

it("moves to the next control instead of its overlapping scroll container", async () => {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <div role="region" tabIndex={0} data-x="0" data-y="40">
          <button data-x="0" data-y="0">
            Video
          </button>
          <button data-x="0" data-y="40">
            Audio
          </button>
        </div>
      </DirectionalNavigationProvider>,
    ),
  );
  button("Video").focus();
  await key("ArrowDown");
  expect(document.activeElement).toBe(button("Audio"));
});

it("starts at an on-screen card after the previous focused row was removed", async () => {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <header>
          <button>Home</button>
        </header>
        <main>
          <input aria-label="Off-screen search" data-y="-500" />
          <button data-nav-primary="" data-y="120">
            Visible card
          </button>
        </main>
      </DirectionalNavigationProvider>,
    ),
  );
  expect(document.activeElement).toBe(document.body);
  await key("ArrowDown");
  expect(document.activeElement).toBe(button("Visible card"));
});

it("resumes at visible controls when an interrupted virtual jump leaves focus on the collection root", async () => {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <main>
          <div
            tabIndex={-1}
            data-nav-collection="catalog"
            data-x="0"
            data-y="100000"
          >
            <a data-nav-primary="" href="#item" data-x="0" data-y="120">
              Visible card
            </a>
          </div>
        </main>
      </DirectionalNavigationProvider>,
    ),
  );
  host.querySelector<HTMLElement>("[data-nav-collection]")!.focus();
  await key("ArrowDown");
  expect(document.activeElement?.textContent).toBe("Visible card");
  expect(document.activeElement?.tagName).toBe("A");
});

it("keeps focus inside the active modal, including popovers without aria-modal", async () => {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <button data-x="90">Background</button>
        <div className="MuiModal-root">
          <button data-x="0">Dialog one</button>
          <button data-x="200">Dialog two</button>
        </div>
      </DirectionalNavigationProvider>,
    ),
  );
  button("Dialog one").focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Dialog two"));
});

it("leaves text editing, native trees and unregistered keyboard handlers untouched", async () => {
  const handled = vi.fn((event) => event.preventDefault());
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <input aria-label="Search" />
        <button data-x="100">Other</button>
        <div role="tree">
          <button>Tree</button>
        </div>
        <button onKeyDown={handled}>Owned</button>
      </DirectionalNavigationProvider>,
    ),
  );
  const input = host.querySelector("input")!;
  input.focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(input);
  button("Tree").focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Tree"));
  button("Owned").focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Owned"));
  expect(handled).toHaveBeenCalledOnce();
});

function Catalog({
  loaded = true,
  identity = "catalog",
}: {
  loaded?: boolean;
  identity?: string;
}) {
  return (
    <DirectionalNavigationProvider enabled>
      <CatalogContent loaded={loaded} identity={identity} />
    </DirectionalNavigationProvider>
  );
}

function CatalogContent({
  loaded = true,
  identity = "catalog",
}: {
  loaded?: boolean;
  identity?: string;
}) {
  const [row, setRow] = useState(0);
  const grid = {
    ref: () => {},
    navigationKey: identity,
    revealItem: (index: number) => setRow(Math.floor(index / 3)),
    rows: [
      {
        key: row,
        index: row,
        start: row * 84,
        end: (row + 1) * 84,
        size: 84,
        lane: 0,
      },
    ],
    range: {
      start: row * 3,
      end: row * 3 + 2,
      visibleStart: row * 3,
      visibleEnd: row * 3 + 2,
    },
    columns: 3,
    rowHeight: 84,
    displayCount: 1000,
    cardWidth: 80,
    itemWidth: 80,
    list: false,
    top: 0,
    height: 28000,
    measureElement: () => {},
  } satisfies ReturnType<typeof useVirtualGrid>;
  return (
    <>
      <button>Outside</button>
      <VirtualGrid
        grid={grid}
        itemKey={(index) => `media:${index}`}
        renderItem={(index) =>
          loaded || index === 0 ? (
            <button data-nav-primary="">Item {index}</button>
          ) : (
            <span>Loading</span>
          )
        }
      />
    </>
  );
}

it("reveals unmounted positions, waits for data, and follows rapid changes without rendering the whole catalog", async () => {
  await act(async () => root.render(<Catalog loaded={false} />));
  button("Item 0").focus();
  await key("ArrowDown");
  expect((document.activeElement as HTMLElement).dataset.navIndex).toBe("3");
  await key("ArrowDown");
  expect((document.activeElement as HTMLElement).dataset.navIndex).toBe("6");
  expect(host.querySelectorAll("[data-nav-item]")).toHaveLength(3);
  await act(async () => root.render(<Catalog />));
  expect(document.activeElement).toBe(button("Item 6"));
});

it.each(["focus", "pointer", "wheel", "blur", "identity"])(
  "does not steal focus from %s while an item is loading",
  async (cancel) => {
    await act(async () => root.render(<Catalog loaded={false} />));
    button("Item 0").focus();
    await key("ArrowDown");
    if (cancel === "pointer") window.dispatchEvent(new Event("pointerdown"));
    else if (cancel === "wheel") window.dispatchEvent(new Event("wheel"));
    else if (cancel === "blur") window.dispatchEvent(new Event("blur"));
    else if (cancel === "focus") button("Outside").focus();
    await act(async () =>
      root.render(
        <Catalog identity={cancel === "identity" ? "another" : "catalog"} />,
      ),
    );
    expect(document.activeElement).not.toBe(button("Item 3"));
  },
);

it("keeps the existing dialog focus restoration after directional movement", async () => {
  function Details() {
    const [open, setOpen] = useState(false);
    return (
      <DirectionalNavigationProvider enabled>
        <button onClick={() => setOpen(true)}>Open details</button>
        <AppDialog open={open} title="Details" onClose={() => setOpen(false)}>
          <button data-x="0" autoFocus>
            First action
          </button>
          <button data-x="200">Last action</button>
        </AppDialog>
      </DirectionalNavigationProvider>
    );
  }
  await act(async () => root.render(<Details />));
  const trigger = button("Open details");
  trigger.focus();
  await act(async () => trigger.click());
  const first = Array.from(document.querySelectorAll("button")).find(
    (element) => element.textContent === "First action",
  )!;
  const last = Array.from(document.querySelectorAll("button")).find(
    (element) => element.textContent === "Last action",
  )!;
  first.focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(last);
  await key("Escape");
  expect(document.activeElement).toBe(trigger);
});
