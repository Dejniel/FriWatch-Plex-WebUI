import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { DirectionalNavigationProvider } from "shared/ui/DirectionalNavigation";
import { installGamepad } from "shared/lib/gamepadInput.test.fixture";
import SearchBar from "./SearchBar";

const search = { results: [], loading: false, error: null };
vi.mock("../model/usePlexSearch", () => ({ usePlexSearch: () => search }));

it("dismisses the search backdrop when controller navigation leaves an empty search field", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const device = installGamepad(),
    host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockImplementation(
    function (this: HTMLElement) {
      return [
        new DOMRect(0, this.tagName === "BUTTON" ? 120 : 0, 200, 40),
      ] as unknown as DOMRectList;
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return this.getClientRects()[0];
    },
  );
  const scroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = () => {};
  try {
    await act(async () =>
      root.render(
        <MemoryRouter>
          <DirectionalNavigationProvider enabled={false} gamepad="auto">
            <SearchBar />
            <button>Library</button>
          </DirectionalNavigationProvider>
        </MemoryRouter>,
      ),
    );
    await act(async () => host.querySelector("input")!.focus());
    expect(
      (host.querySelector(".MuiBackdrop-root") as HTMLElement).style.opacity,
    ).toBe("1");
    await act(async () => device.press(13));
    expect(document.activeElement?.textContent).toBe("Library");
    expect(
      (host.querySelector(".MuiBackdrop-root") as HTMLElement).style.opacity,
    ).toBe("0");
  } finally {
    await act(async () => root.unmount());
    host.remove();
    device.restore();
    HTMLElement.prototype.scrollIntoView = scroll;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
