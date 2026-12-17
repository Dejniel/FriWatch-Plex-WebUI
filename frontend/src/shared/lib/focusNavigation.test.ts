import {
  focusDirection,
  gridFocusIndex,
  ownsKeyboardInput,
  spatialFocusTarget,
} from "./focusNavigation";

it.each([
  [0, "left", null],
  [2, "right", null],
  [2, "down", 5],
  [5, "down", 7],
  [7, "up", 4],
  [6, "down", null],
  [7, "right", null],
  [0, "up", null],
] as const)(
  "moves index %i %s across a partial last row",
  (index, direction, expected) => {
    expect(gridFocusIndex(index, 8, 3, direction)).toBe(expected);
  },
);

it("keeps lists vertical and rejects positions outside the collection", () => {
  expect(gridFocusIndex(4, 10, 1, "right")).toBeNull();
  expect(gridFocusIndex(4, 10, 1, "down")).toBe(5);
  expect(gridFocusIndex(10, 10, 1, "up")).toBeNull();
  expect(gridFocusIndex(0, 0, 1, "down")).toBeNull();
});

it("lets directional navigation leave checkboxes and radios while text inputs retain editing keys", () => {
  const input = document.createElement("input");
  input.type = "checkbox";
  expect(ownsKeyboardInput(input)).toBe(false);
  input.type = "radio";
  expect(ownsKeyboardInput(input)).toBe(false);
  input.type = "text";
  expect(ownsKeyboardInput(input)).toBe(true);
});

it("leaves modified, composed and already handled keys to their owners", () => {
  const key = new KeyboardEvent("keydown", {
    key: "ArrowDown",
    cancelable: true,
  });
  expect(focusDirection(key)).toBe("down");
  key.preventDefault();
  expect(focusDirection(key)).toBeNull();
  expect(
    focusDirection(
      new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true }),
    ),
  ).toBeNull();
  expect(
    focusDirection(
      new KeyboardEvent("keydown", { key: "ArrowRight", isComposing: true }),
    ),
  ).toBeNull();
});

it.each([
  "<input>",
  "<textarea></textarea>",
  "<select></select>",
  '<div contenteditable="true"><span></span></div>',
  '<div role="tree"><button></button></div>',
])("respects native arrows in %s", (markup) => {
  const host = document.createElement("div");
  host.innerHTML = markup;
  expect(
    ownsKeyboardInput(
      host.querySelector("span,li,button") ?? host.firstElementChild!,
    ),
  ).toBe(true);
});

it("prefers aligned destinations and never wraps around to the opposite side", () => {
  const aligned = document.createElement("button");
  const diagonal = document.createElement("button");
  const rect = (x: number, y: number) => new DOMRect(x, y, 80, 40);
  expect(
    spatialFocusTarget(
      rect(0, 0),
      [
        { element: diagonal, rect: rect(90, 60) },
        { element: aligned, rect: rect(180, 0) },
      ],
      "right",
    ),
  ).toBe(aligned);
  expect(
    spatialFocusTarget(
      rect(0, 0),
      [{ element: aligned, rect: rect(180, 0) }],
      "left",
    ),
  ).toBeNull();
});

it("reaches a wide timeline directly above a button before a distant aligned button", () => {
  const timeline = document.createElement("div"),
    back = document.createElement("button");
  expect(
    spatialFocusTarget(
      new DOMRect(0, 700, 48, 48),
      [
        { element: back, rect: new DOMRect(0, 0, 48, 48) },
        { element: timeline, rect: new DOMRect(0, 650, 1000, 18) },
      ],
      "up",
    ),
  ).toBe(timeline);
});
