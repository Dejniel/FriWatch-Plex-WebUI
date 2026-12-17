export type FocusDirection = "left" | "right" | "up" | "down";

const directions: Record<string, FocusDirection> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};
const controls =
  'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]';
const editingKeys =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="reset"]),textarea,select,[contenteditable]:not([contenteditable="false"])';

export function focusDirection(
  event: Pick<
    KeyboardEvent,
    | "key"
    | "altKey"
    | "ctrlKey"
    | "metaKey"
    | "shiftKey"
    | "isComposing"
    | "defaultPrevented"
  >,
) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  )
    return null;
  return directions[event.key] ?? null;
}

export function ownsKeyboardInput(target: Element) {
  return Boolean(target.closest(`${editingKeys},[role="tree"],[role="grid"]`));
}

export function canFocus(element: HTMLElement) {
  const rect = element.getClientRects()[0];
  return (
    !element.matches(':disabled,[aria-disabled="true"]') &&
    !element.closest('[inert],[hidden],[aria-hidden="true"]') &&
    getComputedStyle(element).visibility !== "hidden" &&
    Boolean(rect && rect.width > 0 && rect.height > 0)
  );
}

/** Scroll regions remain Tab stops; directional navigation prefers their controls. */
export function leafFocusTargets(elements: readonly HTMLElement[]) {
  const candidates = new Set(elements),
    containers = new Set<HTMLElement>();
  for (const element of elements) {
    for (
      let parent = element.parentElement;
      parent;
      parent = parent.parentElement
    )
      if (candidates.has(parent)) containers.add(parent);
  }
  return elements.filter((element) => !containers.has(element));
}

export function focusableElements(root: ParentNode) {
  return Array.from(root.querySelectorAll<HTMLElement>(controls)).filter(
    (element) => element.tabIndex >= 0 && canFocus(element),
  );
}

/** A collection has one directional destination per item; Tab retains all actions. */
export function primaryFocus(item: HTMLElement) {
  const preferred = item.querySelector<HTMLElement>("[data-nav-primary]");
  if (preferred && preferred.tabIndex >= 0 && canFocus(preferred))
    return preferred;
  return focusableElements(item)[0] ?? null;
}

export function moveFocus(element: HTMLElement) {
  element.focus({ preventScroll: true });
  element.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });
}

export function gridFocusIndex(
  index: number,
  count: number,
  columns: number,
  direction: FocusDirection,
) {
  if (!Number.isInteger(index) || index < 0 || index >= count || columns < 1)
    return null;
  if (direction === "left") return index % columns > 0 ? index - 1 : null;
  if (direction === "right")
    return (index + 1) % columns !== 0 && index + 1 < count ? index + 1 : null;
  if (direction === "up") return index >= columns ? index - columns : null;
  return Math.floor(index / columns) < Math.floor((count - 1) / columns)
    ? Math.min(index + columns, count - 1)
    : null;
}

/** Prefer aligned controls before diagonals, without depending on DOM order. */
export function spatialFocusTarget(
  origin: DOMRect,
  candidates: readonly { element: HTMLElement; rect: DOMRect }[],
  direction: FocusDirection,
) {
  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  const main = (rect: DOMRect) =>
    horizontal ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2;
  const cross = (rect: DOMRect) =>
    horizontal ? (rect.top + rect.bottom) / 2 : (rect.left + rect.right) / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const { element, rect } of candidates) {
    const distance = (main(rect) - main(origin)) * sign;
    if (distance <= 1) continue;
    const gap = horizontal
      ? Math.max(origin.top - rect.bottom, rect.top - origin.bottom, 0)
      : Math.max(origin.left - rect.right, rect.left - origin.right, 0);
    // A wide timeline is aligned with any control directly below its span.
    const crossDistance = horizontal
      ? Math.max(rect.top - cross(origin), cross(origin) - rect.bottom, 0)
      : Math.max(rect.left - cross(origin), cross(origin) - rect.right, 0);
    const score = distance + crossDistance * 2 + gap * 4;
    if (score < bestScore) {
      bestScore = score;
      best = element;
    }
  }
  return best;
}

export function activeFocusScope() {
  // MUI also uses modal roots for menus/popovers without aria-modal.
  return (
    Array.from(
      new Set(
        Array.from(
          document.querySelectorAll<HTMLElement>(
            '.MuiModal-root,[aria-modal="true"]',
          ),
        ).map(
          (element) =>
            element.closest<HTMLElement>(".MuiModal-root") ?? element,
        ),
      ),
    )
      .filter(canFocus)
      .at(-1) ?? document.body
  );
}

export interface FocusBookmark {
  collection: string;
  item: string;
}

export function focusBookmark(
  element: Element | null,
): FocusBookmark | undefined {
  const collection = element?.closest<HTMLElement>("[data-nav-collection]");
  const item = element?.closest<HTMLElement>("[data-nav-key]");
  return collection && item
    ? {
        collection: collection.dataset.navCollection!,
        item: item.dataset.navKey!,
      }
    : undefined;
}

export function bookmarkedFocus(bookmark: FocusBookmark) {
  const collection = Array.from(
    document.querySelectorAll<HTMLElement>("[data-nav-collection]"),
  ).find((element) => element.dataset.navCollection === bookmark.collection);
  const item =
    collection &&
    Array.from(collection.querySelectorAll<HTMLElement>("[data-nav-key]")).find(
      (element) => element.dataset.navKey === bookmark.item,
    );
  return item ? primaryFocus(item) : null;
}
