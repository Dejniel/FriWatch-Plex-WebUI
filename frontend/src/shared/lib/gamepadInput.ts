import type { NavigationCommand } from "./navigationCommands";

export type GamepadMode = "auto" | "on" | "off";
export type GamepadSnapshot = Pick<
  Gamepad,
  "index" | "connected" | "mapping" | "axes" | "buttons"
>;
export const gamepadMode = (value: string | undefined): GamepadMode =>
  value === "on" || value === "off" ? value : "auto";
const actions = new Map<number, NavigationCommand>([
  [0, "accept"],
  [1, "back"],
  [2, "context"],
  [9, "playPause"],
]);
const directions = new Map<number, NavigationCommand>([
  [12, "up"],
  [13, "down"],
  [14, "left"],
  [15, "right"],
]);

function pressedCommands(
  pad: GamepadSnapshot,
  previous: ReadonlySet<NavigationCommand>,
) {
  const pressed = new Set<NavigationCommand>();
  for (const [button, command] of actions)
    if (pad.buttons[button]?.pressed) pressed.add(command);
  for (const [button, command] of directions)
    if (pad.buttons[button]?.pressed) {
      pressed.add(command);
      return pressed;
    }
  const x = pad.axes[0] ?? 0,
    y = pad.axes[1] ?? 0;
  const horizontal = previous.has("left") || previous.has("right");
  const vertical = previous.has("up") || previous.has("down");
  const useHorizontal =
    Math.abs(x) > Math.abs(y) + (vertical ? 0.15 : horizontal ? -0.15 : 0);
  const direction = useHorizontal
    ? x < 0
      ? "left"
      : "right"
    : y < 0
      ? "up"
      : "down";
  const threshold = previous.has(direction) ? 0.35 : 0.55;
  if ((useHorizontal ? Math.abs(x) : Math.abs(y)) >= threshold)
    pressed.add(direction);
  return pressed;
}

/** Device edges and repeat timing are independent of rendering and browser events. */
export class GamepadInput {
  private previous = new Map<number, Set<NavigationCommand>>();
  private active: number | null = null;
  private repeat: { command: NavigationCommand; at: number } | null = null;

  reset(pads: readonly (GamepadSnapshot | null)[] = []) {
    this.previous.clear();
    this.active = null;
    this.repeat = null;
    for (const pad of pads)
      if (pad?.connected && pad.mapping === "standard")
        this.previous.set(pad.index, pressedCommands(pad, new Set()));
  }

  sample(
    pads: readonly (GamepadSnapshot | null)[],
    now: number,
  ): NavigationCommand | null {
    let fresh: { index: number; command: NavigationCommand } | null = null;
    const connected = new Set<number>();
    for (const pad of pads) {
      if (!pad?.connected || pad.mapping !== "standard") continue;
      connected.add(pad.index);
      const previous = this.previous.get(pad.index) ?? new Set();
      const pressed = pressedCommands(pad, previous);
      this.previous.set(pad.index, pressed);
      const command = [...pressed].find((item) => !previous.has(item));
      if (!fresh && command) fresh = { index: pad.index, command };
    }
    for (const index of this.previous.keys())
      if (!connected.has(index)) this.previous.delete(index);
    if (fresh) {
      this.active = fresh.index;
      this.repeat = [...directions.values()].includes(fresh.command)
        ? { command: fresh.command, at: now + 350 }
        : null;
      return fresh.command;
    }
    if (
      !this.repeat ||
      this.active === null ||
      !this.previous.get(this.active)?.has(this.repeat.command)
    ) {
      this.repeat = null;
      return null;
    }
    if (this.repeat && now >= this.repeat.at) {
      this.repeat.at = now + 110;
      return this.repeat.command;
    }
    return null;
  }
}

/** Poll only a focused, visible page with connected devices. Resume requires fresh input. */
export function observeGamepadInput(
  send: (command: NavigationCommand) => void,
  disconnect: () => void,
) {
  if (!navigator.getGamepads) return () => {};
  const input = new GamepadInput();
  const lifetime = new AbortController();
  let frame = 0;
  let focused = document.hasFocus();
  const read = () => {
    try {
      return Array.from(navigator.getGamepads());
    } catch {
      return [];
    }
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    input.reset();
  };
  const tick = (now: number) => {
    frame = 0;
    if (!focused || document.hidden) return;
    const pads = read();
    if (!pads.some((pad) => pad?.connected)) {
      input.reset();
      disconnect();
      return;
    }
    const command = input.sample(pads, now);
    if (command) send(command);
    if (!lifetime.signal.aborted && focused && !document.hidden)
      frame = requestAnimationFrame(tick);
  };
  const start = () => {
    if (!frame && focused && !document.hidden)
      frame = requestAnimationFrame(tick);
  };
  const resume = () => {
    input.reset(read());
    start();
  };
  window.addEventListener("gamepadconnected", start, {
    signal: lifetime.signal,
  });
  window.addEventListener(
    "gamepaddisconnected",
    () => {
      if (!read().some((pad) => pad?.connected)) {
        stop();
        disconnect();
      }
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "blur",
    () => {
      focused = false;
      stop();
    },
    { signal: lifetime.signal },
  );
  window.addEventListener(
    "focus",
    () => {
      focused = true;
      resume();
    },
    { signal: lifetime.signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) stop();
      else resume();
    },
    { signal: lifetime.signal },
  );
  input.reset(read());
  if (read().some((pad) => pad?.connected)) start();
  return () => {
    lifetime.abort();
    stop();
  };
}
