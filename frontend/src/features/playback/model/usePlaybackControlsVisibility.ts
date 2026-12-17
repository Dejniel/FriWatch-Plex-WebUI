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
  const show = useCallback(() => {
    window.clearTimeout(timeout.current);
    setShown(true);
    timeout.current = window.setTimeout(() => {
      const current = latest.current;
      if (current.popupOpen) return;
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
    const focus = (event: FocusEvent) => {
      if (event.target !== surface) show();
    };
    surface?.addEventListener("pointermove", show);
    surface?.addEventListener("focusin", focus);
    show();
    return () => {
      window.clearTimeout(timeout.current);
      surface?.removeEventListener("pointermove", show);
      surface?.removeEventListener("focusin", focus);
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
