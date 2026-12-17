import { GamepadInput, gamepadMode, observeGamepadInput } from "./gamepadInput";
import { installGamepad, testGamepad } from "./gamepadInput.test.fixture";

it("uses explicit modes and defaults unknown preferences to automatic", () => {
  expect(gamepadMode(undefined)).toBe("auto");
  expect(gamepadMode("off")).toBe("off");
  expect(gamepadMode("on")).toBe("on");
});

it("repeats only directions, with an initial delay and a bounded repeat rate", () => {
  const input = new GamepadInput(),
    pad = testGamepad();
  pad.buttons[15].pressed = true;
  expect(input.sample([pad], 0)).toBe("right");
  expect(input.sample([pad], 349)).toBeNull();
  expect(input.sample([pad], 350)).toBe("right");
  expect(input.sample([pad], 459)).toBeNull();
  expect(input.sample([pad], 460)).toBe("right");
  pad.buttons[15].pressed = false;
  expect(input.sample([pad], 600)).toBeNull();
  pad.buttons[0].pressed = true;
  expect(input.sample([pad], 700)).toBe("accept");
  expect(input.sample([pad], 1200)).toBeNull();
});

it("keeps stick drift inside the dead zone and uses hysteresis when held", () => {
  const input = new GamepadInput(),
    pad = testGamepad();
  pad.axes = [0.2, -0.3];
  expect(input.sample([pad], 0)).toBeNull();
  pad.axes = [0.6, 0.1];
  expect(input.sample([pad], 10)).toBe("right");
  pad.axes = [0.4, 0.1];
  expect(input.sample([pad], 360)).toBe("right");
  pad.axes = [0.2, 0.1];
  expect(input.sample([pad], 500)).toBeNull();
  pad.axes = [0.1, -0.8];
  expect(input.sample([pad], 510)).toBe("up");
});

it("lets fresh input select one controller without repeats from another controller", () => {
  const input = new GamepadInput(),
    one = testGamepad(0),
    two = testGamepad(1);
  one.buttons[15].pressed = true;
  expect(input.sample([one, null, two], 0)).toBe("right");
  two.buttons[1].pressed = true;
  expect(input.sample([one, two], 20)).toBe("back");
  expect(input.sample([one, two], 500)).toBeNull();
  one.buttons[15].pressed = false;
  input.sample([one, two], 510);
  one.buttons[12].pressed = true;
  expect(input.sample([one, two], 520)).toBe("up");
});

it("keeps small diagonal stick changes from generating a fresh direction every frame", () => {
  const input = new GamepadInput(),
    pad = testGamepad();
  pad.axes = [0.65, 0.6];
  expect(input.sample([pad], 0)).toBe("right");
  pad.axes = [0.6, 0.65];
  expect(input.sample([pad], 16)).toBeNull();
  expect(input.sample([pad], 350)).toBe("right");
  pad.axes = [0.5, 0.8];
  expect(input.sample([pad], 360)).toBe("down");
});

it("ignores unknown controller layouts and clears disconnected devices", () => {
  const input = new GamepadInput(),
    pad = testGamepad();
  pad.mapping = "";
  pad.buttons[0].pressed = true;
  expect(input.sample([pad], 0)).toBeNull();
  pad.mapping = "standard";
  expect(input.sample([pad], 10)).toBe("accept");
  input.sample([], 20);
  expect(input.sample([pad], 30)).toBe("accept");
});

it("requires a fresh press after a paused input source resumes", () => {
  const input = new GamepadInput(),
    pad = testGamepad();
  pad.buttons[15].pressed = true;
  input.reset([pad]);
  expect(input.sample([pad], 1000)).toBeNull();
  pad.buttons[15].pressed = false;
  input.sample([pad], 1010);
  pad.buttons[15].pressed = true;
  expect(input.sample([pad], 1020)).toBe("right");
});

it("stops polling in the background and never replays a held action on return", () => {
  const device = installGamepad();
  const send = vi.fn(),
    disconnect = vi.fn();
  const stop = observeGamepadInput(send, disconnect);
  try {
    device.press(0);
    expect(send).toHaveBeenLastCalledWith("accept");
    window.dispatchEvent(new Event("blur"));
    expect(device.frames.size).toBe(0);
    device.release();
    device.press(1);
    window.dispatchEvent(new Event("focus"));
    device.tick();
    expect(send).toHaveBeenCalledTimes(1);
    device.release();
    device.press(1);
    expect(send).toHaveBeenLastCalledWith("back");
    device.pad.connected = false;
    device.tick();
    expect(device.frames.size).toBe(0);
    expect(disconnect).toHaveBeenCalledOnce();
  } finally {
    stop();
    device.restore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("does not schedule another frame when a command disables the input source", () => {
  const device = installGamepad();
  let stop = () => {};
  stop = observeGamepadInput(
    () => stop(),
    () => {},
  );
  try {
    device.press(0);
    expect(device.frames.size).toBe(0);
  } finally {
    stop();
    device.restore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it("pauses on a hidden document even when the window has not blurred", () => {
  const device = installGamepad(),
    send = vi.fn();
  const hidden = vi.spyOn(document, "hidden", "get");
  const stop = observeGamepadInput(send, () => {});
  try {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(device.frames.size).toBe(0);
    device.press(1);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    device.tick();
    expect(send).not.toHaveBeenCalled();
    device.release();
    device.press(1);
    expect(send).toHaveBeenLastCalledWith("back");
  } finally {
    stop();
    device.restore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
