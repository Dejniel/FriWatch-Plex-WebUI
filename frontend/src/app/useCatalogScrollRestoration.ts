import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import {
  bookmarkedFocus,
  focusBookmark,
  type FocusBookmark,
} from "shared/lib/focusNavigation";

/** History positions are UI state, independent of cached server responses. */
export function useCatalogScrollRestoration(directional = false) {
  const directionalMode = useRef(directional);
  directionalMode.current = directional;
  const location = useLocation();
  const navigation = useNavigationType();
  const positions = useRef(
    new Map<string, { scroll: number; focus?: FocusBookmark }>(),
  );
  const previousPath = useRef(location.pathname);
  useLayoutEffect(() => {
    const saved = positions.current;
    const changedPath = previousPath.current !== location.pathname;
    previousPath.current = location.pathname;
    const target = navigation === "POP" ? saved.get(location.key) : undefined;
    let frame = 0;
    let observer: ResizeObserver | null = null;
    let focusObserver: MutationObserver | null = null;
    const lifetime = new AbortController();
    const stopFocusRestore = () => focusObserver?.disconnect();
    const stopRestore = () => {
      observer?.disconnect();
      stopFocusRestore();
      cancelAnimationFrame(frame);
      lifetime.abort();
    };
    if (target) {
      for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) {
        window.addEventListener(type, stopRestore, {
          capture: true,
          passive: true,
          signal: lifetime.signal,
        });
      }
      window.addEventListener("blur", stopRestore, { signal: lifetime.signal });
    }
    if (directionalMode.current && changedPath && target?.focus) {
      const restoreFocus = () => {
        if (!directionalMode.current) {
          stopFocusRestore();
          return;
        }
        const element = bookmarkedFocus(target.focus!);
        if (element && !element.closest('[aria-hidden="true"]')) {
          element.focus({ preventScroll: true });
          stopFocusRestore();
        }
      };
      focusObserver = new MutationObserver(restoreFocus);
      focusObserver.observe(document.body, { childList: true, subtree: true });
      restoreFocus();
    }
    if (
      (location.pathname.startsWith("/browse/") ||
        location.pathname.startsWith("/search")) &&
      (changedPath || target !== undefined)
    ) {
      const restore = () => {
        window.scrollTo({ top: target?.scroll ?? 0, behavior: "instant" });
        if (target === undefined || window.scrollY >= target.scroll - 1)
          observer?.disconnect();
      };
      if (target !== undefined) {
        observer = new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(restore);
        });
        observer.observe(document.body);
      }
      restore();
    }
    let lastScroll = window.scrollY;
    let lastFocus = focusBookmark(document.activeElement);
    const rememberFocus = () => {
      const bookmark = focusBookmark(document.activeElement);
      if (bookmark) lastFocus = bookmark;
    };
    const remember = () => {
      lastScroll = window.scrollY;
    };
    window.addEventListener("scroll", remember, { passive: true });
    document.addEventListener("focusin", rememberFocus);
    return () => {
      saved.set(location.key, { scroll: lastScroll, focus: lastFocus });
      window.removeEventListener("scroll", remember);
      if (saved.size > 100) saved.delete(saved.keys().next().value!);
      stopRestore();
      document.removeEventListener("focusin", rememberFocus);
    };
  }, [location.key, location.pathname, navigation]);
}
