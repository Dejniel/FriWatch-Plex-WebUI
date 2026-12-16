import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from "react";
import {
  canFocus,
  focusDirection,
  gridFocusIndex,
  moveFocus,
  ownsArrowKeys,
  primaryFocus,
} from "shared/lib/focusNavigation";
import { useDirectionalNavigation } from "./DirectionalNavigation";

/** Reveal an indexed item first, then focus its real control when it is mounted. */
export function useDirectionalCollection({
  root,
  count,
  columns,
  identity,
  reveal,
}: {
  root: RefObject<HTMLElement | null>;
  count: number;
  columns: number;
  identity: string;
  reveal: (index: number) => void;
}) {
  const enabled = useDirectionalNavigation();
  const pending = useRef<{
    index: number;
    cancel: () => void;
    finish: () => void;
  } | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current?.cancel();
    },
    [enabled, identity],
  );
  useLayoutEffect(() => {
    if (pending.current && pending.current.index >= count)
      pending.current.cancel();
    else pending.current?.finish();
  });

  return (event: KeyboardEvent<HTMLElement>) => {
    const direction = focusDirection(event.nativeEvent);
    const target = event.target;
    const container = root.current;
    if (
      !enabled ||
      !direction ||
      !container ||
      !(target instanceof HTMLElement) ||
      ownsArrowKeys(target)
    )
      return;
    const item = target.closest<HTMLElement>("[data-nav-item]");
    if (
      item?.closest("[data-nav-collection]") !== container &&
      target !== container
    )
      return;
    if (item && target !== item && target !== primaryFocus(item)) return;
    const index = pending.current?.index ?? Number(item?.dataset.navIndex);
    const next = gridFocusIndex(index, count, columns, direction);
    if (next === null || !Number.isFinite(next)) return;
    event.preventDefault();
    pending.current?.cancel();

    const lifetime = new AbortController();
    const cancel = () => {
      observer.disconnect();
      lifetime.abort();
      pending.current = null;
    };
    const finish = () => {
      const destination = container.querySelector<HTMLElement>(
        `[data-nav-index="${next}"]`,
      );
      if (
        !destination ||
        !canFocus(destination) ||
        destination.closest("[data-nav-collection]") !== container
      )
        return;
      const control = primaryFocus(destination);
      // An unloaded position is a temporary focus anchor, never a new Tab stop.
      moveFocus(control ?? destination);
      if (control) cancel();
    };
    const focusChanged = () => {
      const active = document.activeElement;
      if (
        active !== container &&
        (!active ||
          !container.contains(active) ||
          !active.closest(`[data-nav-index="${next}"]`))
      )
        cancel();
    };
    const observer = new MutationObserver(finish);
    pending.current = { index: next, cancel, finish };
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["inert", "disabled", "aria-disabled"],
    });
    for (const type of ["pointerdown", "wheel", "touchstart"]) {
      window.addEventListener(type, cancel, {
        capture: true,
        passive: true,
        signal: lifetime.signal,
      });
    }
    window.addEventListener("blur", cancel, { signal: lifetime.signal });
    document.addEventListener("focusin", focusChanged, {
      signal: lifetime.signal,
    });
    container.focus({ preventScroll: true });
    reveal(next);
    finish();
  };
}
