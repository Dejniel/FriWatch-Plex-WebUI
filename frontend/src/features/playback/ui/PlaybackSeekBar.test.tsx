import { act, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { installGamepad } from "shared/lib/gamepadInput.test.fixture";
import { DirectionalNavigationProvider } from "shared/ui/DirectionalNavigation";
import { usePlaybackControlsVisibility } from "../model/usePlaybackControlsVisibility";
import { PlaybackSeekBar } from "./PlaybackSeekBar";

let host: HTMLDivElement, root: Root;
let controls: ReturnType<typeof usePlaybackControlsVisibility>;
let device: ReturnType<typeof installGamepad> | undefined;
const seekTo = vi.fn(),
  seekBy = vi.fn();

function View() {
  const surface = useRef<HTMLDivElement>(null);
  const position = useRef(60);
  const [progress, setProgress] = useState(position.current);
  controls = usePlaybackControlsVisibility({
    getSurface: () => surface.current,
    playing: true,
    popupOpen: false,
  });
  const update = (seconds: number) => {
    position.current = seconds;
    setProgress(seconds);
  };
  return (
    <div ref={surface} tabIndex={-1} aria-label="Video surface">
      <button>Pause</button>
      <PlaybackSeekBar
        duration={600}
        progress={progress}
        buffered={120}
        onInteraction={controls.show}
        seekTo={(seconds) => {
          seekTo(seconds);
          update(seconds);
        }}
        seekBy={(seconds) => {
          seekBy(seconds);
          update(position.current + seconds);
        }}
      />
    </div>
  );
}
const timeline = () => host.querySelector<HTMLElement>('[role="slider"]')!;
const track = () =>
  host.querySelector<HTMLElement>('[data-testid="main-track"]')!;
const key = () =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "ArrowRight",
      code: "ArrowRight",
      repeat: true,
      bubbles: true,
      cancelable: true,
    }),
  );
const pointer = (
  type: string,
  pointerType = "mouse",
  target: EventTarget = track(),
) => {
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerId: 1,
      pointerType,
      button: 0,
      bubbles: true,
      cancelable: true,
    }),
  );
};
async function render(keyboard = true, gamepad = false) {
  await act(async () =>
    root.render(
      <DirectionalNavigationProvider
        enabled={keyboard}
        gamepad={gamepad ? "on" : "off"}
      >
        <View />
      </DirectionalNavigationProvider>,
    ),
  );
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 400, 18),
  );
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(0, 0, 400, 18),
  ] as unknown as DOMRectList);
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(async () => {
  await act(async () => root.unmount());
  device?.restore();
  device = undefined;
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each(["keyboard", "native", "gamepad"])(
  "keeps focus and controls alive through more than five seconds of %s seeking, then hides on inactivity",
  async (source) => {
    if (source === "gamepad") device = installGamepad();
    await render(source === "keyboard", source === "gamepad");
    await act(async () => timeline().focus());
    for (let i = 0; i < 8; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
        if (device) {
          if (i === 0) {
            device.release();
            device.press(15);
          } else device.tick(1000);
        } else key();
      });
    }
    expect(timeline().getAttribute("aria-valuenow")).toBe("140");
    expect(seekBy).toHaveBeenCalledTimes(8);
    expect(controls.visible).toBe(true);
    expect(document.activeElement).toBe(timeline());
    await act(async () => {
      if (device) device.release();
      else
        timeline().dispatchEvent(
          new KeyboardEvent("keyup", {
            key: "ArrowRight",
            code: "ArrowRight",
            bubbles: true,
          }),
        );
    });
    await act(async () => vi.advanceTimersByTime(4999));
    expect(controls.visible).toBe(true);
    await act(async () => vi.advanceTimersByTime(2));
    expect(controls.visible).toBe(false);
    expect(document.activeElement).toBe(host.firstElementChild);
  },
);

it("focuses the timeline before the seek widget cancels mouse focus, and continues directly with arrow keys", async () => {
  await render();
  await act(async () => host.querySelector("button")!.focus());
  await act(async () => {
    pointer("pointerdown");
    track().dispatchEvent(
      new MouseEvent("mousedown", {
        clientX: 120,
        bubbles: true,
        cancelable: true,
      }),
    );
    window.dispatchEvent(new MouseEvent("mousemove", { clientX: 240 }));
    window.dispatchEvent(new MouseEvent("mouseup", { clientX: 240 }));
    pointer("pointerup", "mouse", window);
  });
  expect(seekTo).toHaveBeenLastCalledWith(360);
  expect(document.activeElement).toBe(timeline());
  await act(async () => {
    key();
  });
  expect(timeline().getAttribute("aria-valuenow")).toBe("370");
  expect(seekBy).toHaveBeenCalledExactlyOnceWith(10);
});

it.each(["mouse", "touch"])(
  "does not hide during a stationary %s drag and restarts the timeout after release outside the player",
  async (source) => {
    await render();
    await act(async () => {
      pointer("pointerdown", source);
    });
    expect(document.activeElement).toBe(timeline());
    await act(async () => vi.advanceTimersByTime(8000));
    expect(controls.visible).toBe(true);
    expect(document.activeElement).toBe(timeline());
    await act(async () => {
      pointer("pointerup", source, window);
    });
    await act(async () => vi.advanceTimersByTime(4999));
    expect(controls.visible).toBe(true);
    await act(async () => vi.advanceTimersByTime(2));
    expect(controls.visible).toBe(false);
  },
);
