import {
  focusDirection,
  gridFocusIndex,
  ownsArrowKeys,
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

it("lets directional navigation leave checkboxes while text and radio inputs retain native arrows", () => {
  const input = document.createElement("input");
  input.type = "checkbox";
  expect(ownsArrowKeys(input)).toBe(false);
  input.type = "radio";
  expect(ownsArrowKeys(input)).toBe(true);
  input.type = "text";
  expect(ownsArrowKeys(input)).toBe(true);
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
  '<div role="slider"></div>',
  '<ul role="menu"><li></li></ul>',
  '<div data-focus-navigation="native"><button></button></div>',
])("respects native arrows in %s", (markup) => {
  const host = document.createElement("div");
  host.innerHTML = markup;
  expect(
    ownsArrowKeys(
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
