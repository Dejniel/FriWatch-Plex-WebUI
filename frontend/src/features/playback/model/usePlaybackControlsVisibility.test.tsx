import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { usePlaybackControlsVisibility } from "./usePlaybackControlsVisibility";

let host: HTMLDivElement, root: Root;
let visibility: ReturnType<typeof usePlaybackControlsVisibility>;
function View({ popup = false, playing = true }) {
  const surface = useRef<HTMLDivElement>(null);
  visibility = usePlaybackControlsVisibility({
    getSurface: () => surface.current,
    playing,
    popupOpen: popup,
  });
  return (
    <div ref={surface} tabIndex={-1}>
      <button>Play</button>
    </div>
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  expect(vi.getTimerCount()).toBe(0);
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps controls alive for input and moves focus off controls before hiding them", async () => {
  await act(async () => root.render(<View />));
  await act(async () => host.querySelector("button")!.focus());
  await act(async () => vi.advanceTimersByTime(4500));
  await act(async () => visibility.show());
  await act(async () => vi.advanceTimersByTime(4500));
  expect(visibility.visible).toBe(true);
  await act(async () => vi.advanceTimersByTime(501));
  expect(visibility.visible).toBe(false);
  expect(document.activeElement).toBe(host.firstElementChild);
});

it("keeps open popups and paused playback visible", async () => {
  await act(async () => root.render(<View popup />));
  await act(async () => vi.advanceTimersByTime(10000));
  expect(visibility.visible).toBe(true);
  await act(async () => root.render(<View playing={false} />));
  await act(async () => vi.advanceTimersByTime(10000));
  expect(visibility.visible).toBe(true);
});

it.each(["pointercancel", "blur", "pointermove"])(
  "releases a held pointer after %s instead of keeping controls visible forever",
  async (event) => {
    await act(async () => root.render(<View />));
    await act(async () => {
      host.firstElementChild!.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: 7,
          button: 0,
          bubbles: true,
        }),
      );
      vi.advanceTimersByTime(6000);
    });
    expect(visibility.visible).toBe(true);
    await act(async () =>
      (event === "pointermove"
        ? host.firstElementChild!
        : window
      ).dispatchEvent(
        event === "blur"
          ? new Event(event)
          : new PointerEvent(event, { pointerId: 7, buttons: 0 }),
      ),
    );
    await act(async () => vi.advanceTimersByTime(5001));
    expect(visibility.visible).toBe(false);
  },
);
