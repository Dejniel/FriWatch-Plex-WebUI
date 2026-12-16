import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DirectionalNavigationProvider } from "./DirectionalNavigation";
import VirtualGrid from "./VirtualGrid";
import AppDialog from "./AppDialog";
import type { useVirtualGrid } from "shared/lib/useVirtualGrid";

let host: HTMLDivElement, root: Root;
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
  host.remove();
  scroll.mockClear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
async function key(key: string) {
  await act(async () =>
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    ),
  );
}
const button = (text: string) =>
  Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
    (element) => element.textContent === text,
  )!;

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

it("leaves text editing, player commands and child keyboard handlers untouched", async () => {
  const handled = vi.fn((event) => event.preventDefault());
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider enabled>
        <input aria-label="Search" />
        <button data-x="100">Other</button>
        <div data-focus-navigation="native">
          <button>Player</button>
        </div>
        <button onKeyDown={handled}>Owned</button>
      </DirectionalNavigationProvider>,
    ),
  );
  const input = host.querySelector("input")!;
  input.focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(input);
  button("Player").focus();
  await key("ArrowRight");
  expect(document.activeElement).toBe(button("Player"));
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
    <DirectionalNavigationProvider enabled>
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
    </DirectionalNavigationProvider>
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
