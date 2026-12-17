export function testGamepad(index = 0) {
  return {
    index,
    connected: true,
    mapping: "standard" as GamepadMappingType,
    axes: [0, 0],
    buttons: Array.from({ length: 17 }, () => ({
      pressed: false,
      value: 0,
      touched: false,
    })),
  };
}

/** A deterministic browser input source, including the real observer's RAF lifecycle. */
export function installGamepad() {
  const pad = testGamepad();
  const frames = new Map<number, FrameRequestCallback>();
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "getGamepads");
  let time = 0,
    id = 0;
  Object.defineProperty(navigator, "getGamepads", {
    configurable: true,
    value: () => [pad],
  });
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (index: number) =>
    frames.delete(index),
  );
  const tick = (milliseconds = 16) => {
    time += milliseconds;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(time));
  };
  return {
    pad,
    tick,
    frames,
    press(button: number) {
      pad.buttons[button].pressed = true;
      pad.buttons[button].value = 1;
      tick();
    },
    release() {
      pad.buttons.forEach((button) => {
        button.pressed = false;
        button.value = 0;
      });
      pad.axes = [0, 0];
      tick();
    },
    restore() {
      if (descriptor)
        Object.defineProperty(navigator, "getGamepads", descriptor);
      else Reflect.deleteProperty(navigator, "getGamepads");
    },
  };
}
