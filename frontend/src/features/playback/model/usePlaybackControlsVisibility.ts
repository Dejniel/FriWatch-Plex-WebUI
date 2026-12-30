import { useCallback, useEffect, useRef, useState } from "react";

/** Pointer, focus and controller activity share one controls timeout. */
export function usePlaybackControlsVisibility(options: {
  getSurface: () => HTMLElement | null;
  playing: boolean;
  popupOpen: boolean;
}) {
  const latest = useRef(options);
  latest.current = options;
  const [shown, setShown] = useState(true);
  const timeout = useRef<number | undefined>(undefined);
  const pointers = useRef(new Set<number>());
  const show = useCallback(() => {
    window.clearTimeout(timeout.current);
    setShown(true);
    timeout.current = window.setTimeout(() => {
      const current = latest.current;
      if (current.popupOpen || pointers.current.size) return;
      const surface = current.getSurface();
      if (
        current.playing &&
        surface?.contains(document.activeElement) &&
        document.activeElement !== surface
      )
        surface.focus({ preventScroll: true });
      setShown(false);
    }, 5000);
  }, []);
  const visible = shown || !options.playing || options.popupOpen;
  useEffect(() => {
    const surface = latest.current.getSurface();
    const pointerIds = pointers.current;
    const lifetime = new AbortController();
    const focus = (event: FocusEvent) => {
      if (event.target !== surface) show();
    };
    const press = (event: PointerEvent) => {
      if (event.button !== 0) return;
      pointerIds.add(event.pointerId);
      show();
    };
    const release = (event: PointerEvent) => {
      if (pointerIds.delete(event.pointerId)) show();
    };
    const move = (event: PointerEvent) => {
      // Re-entering after a release outside the browser can miss pointerup.
      if (event.buttons === 0) pointerIds.delete(event.pointerId);
      show();
    };
    const cancel = () => {
      if (!pointerIds.size) return;
      pointerIds.clear();
      show();
    };
    const { signal } = lifetime;
    surface?.addEventListener("pointermove", move, { signal });
    surface?.addEventListener("focusin", focus, { signal });
    surface?.addEventListener("pointerdown", press, { signal, capture: true });
    window.addEventListener("pointerup", release, { signal, capture: true });
    window.addEventListener("pointercancel", release, {
      signal,
      capture: true,
    });
    window.addEventListener("blur", cancel, { signal });
    show();
    return () => {
      window.clearTimeout(timeout.current);
      lifetime.abort();
      pointerIds.clear();
    };
  }, [show]);
  useEffect(() => {
    const surface = latest.current.getSurface();
    if (surface)
      surface.style.cursor = options.playing && !visible ? "none" : "default";
    return () => {
      if (surface) surface.style.cursor = "default";
    };
  }, [options.playing, visible]);
  return { visible, show };
}
