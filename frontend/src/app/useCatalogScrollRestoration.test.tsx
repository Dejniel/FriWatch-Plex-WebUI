import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  Link,
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";
import { useCatalogScrollRestoration } from "./useCatalogScrollRestoration";

let host: HTMLDivElement, root: Root;
let finishLoading: () => void;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(0, 0, 200, 80),
  ] as unknown as DOMRectList);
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

function Catalog({ delayed }: { delayed: boolean }) {
  const [loaded, setLoaded] = useState(!delayed);
  finishLoading = () => setLoaded(true);
  return (
    <div data-nav-collection="music">
      <div data-nav-key="album:42">
        {loaded ? (
          <Link data-nav-primary="" to="/browse/music/item/42">
            Album
          </Link>
        ) : (
          "Loading"
        )}
      </div>
      <div data-nav-key="album:43">
        <Link data-nav-primary="" to="/browse/music/item/43">
          Other album
        </Link>
      </div>
    </div>
  );
}
function Screen({
  delayed,
  directional = true,
}: {
  delayed: boolean;
  directional?: boolean;
}) {
  useCatalogScrollRestoration(directional);
  const navigate = useNavigate();
  return (
    <Routes>
      <Route path="/browse/music" element={<Catalog delayed={delayed} />} />
      <Route
        path="/browse/music/item/:id"
        element={<button onClick={() => navigate(-1)}>Back</button>}
      />
    </Routes>
  );
}

it("does not replay history scrolling when controller input becomes active", async () => {
  const view = (directional: boolean) => (
    <MemoryRouter initialEntries={["/browse/music"]}>
      <Screen delayed={false} directional={directional} />
    </MemoryRouter>
  );
  await act(async () => root.render(view(false)));
  const scrolls = vi.mocked(window.scrollTo).mock.calls.length;
  await act(async () => root.render(view(true)));
  expect(window.scrollTo).toHaveBeenCalledTimes(scrolls);
});
async function visitAndReturn() {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/browse/music"]}>
        <Screen delayed />
      </MemoryRouter>,
    ),
  );
  await act(async () => finishLoading());
  const album = host.querySelector<HTMLAnchorElement>(
    'a[href="/browse/music/item/42"]',
  )!;
  album.focus();
  await act(async () => album.click());
  await act(async () =>
    host.querySelector<HTMLButtonElement>("button")!.click(),
  );
}

it("restores the same media identity after a route return and delayed catalog read", async () => {
  await visitAndReturn();
  expect(host.textContent).toContain("Loading");
  await act(async () => finishLoading());
  expect(document.activeElement?.textContent).toBe("Album");
});

it("does not replace the user's new choice while restoration waits for data", async () => {
  await visitAndReturn();
  window.dispatchEvent(new Event("pointerdown"));
  const other = host.querySelector<HTMLAnchorElement>(
    'a[href="/browse/music/item/43"]',
  )!;
  other.focus();
  await act(async () => finishLoading());
  expect(document.activeElement).toBe(other);
});
