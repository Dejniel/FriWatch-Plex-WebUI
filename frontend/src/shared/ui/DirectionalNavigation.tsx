import {
  createContext,
  useContext,
  useEffect,
  type PropsWithChildren,
} from "react";
import {
  activeFocusScope,
  focusableElements,
  focusDirection,
  moveFocus,
  ownsArrowKeys,
  primaryFocus,
  spatialFocusTarget,
} from "shared/lib/focusNavigation";

const DirectionalNavigation = createContext(false);
export const useDirectionalNavigation = () => useContext(DirectionalNavigation);

/** Collections own logical movement; the shell handles movement between regions. */
export function DirectionalNavigationProvider({
  enabled,
  children,
}: PropsWithChildren<{ enabled: boolean }>) {
  useEffect(() => {
    if (!enabled) return;
    document.documentElement.dataset.directionalNavigation = "true";
    const keydown = (event: KeyboardEvent) => {
      const direction = focusDirection(event);
      const active =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (!direction || (active && ownsArrowKeys(active))) return;
      const scope = activeFocusScope();
      const currentItem = active?.closest("[data-nav-item]");
      const candidates = focusableElements(scope).filter((element) => {
        if (element === active) return false;
        const item = element.closest<HTMLElement>("[data-nav-item]");
        return !item || item === currentItem || primaryFocus(item) === element;
      });
      const origin =
        active && active !== document.body && scope.contains(active)
          ? active
          : null;
      const visibleContent = !origin
        ? candidates.filter((element) => {
            const rect = element.getBoundingClientRect();
            return (
              element.closest("main") &&
              rect.top >= 0 &&
              rect.top < window.innerHeight &&
              rect.left >= 0 &&
              rect.left < window.innerWidth
            );
          })
        : [];
      // Enter content first when navigation starts without an existing focus.
      const next = origin
        ? spatialFocusTarget(
            origin.getBoundingClientRect(),
            candidates.map((element) => ({
              element,
              rect: element.getBoundingClientRect(),
            })),
            direction,
          )
        : (visibleContent.find((element) =>
            element.hasAttribute("data-nav-primary"),
          ) ??
          visibleContent[0] ??
          candidates.find((element) => element.closest("main")) ??
          candidates[0]);
      if (next) {
        event.preventDefault();
        moveFocus(next);
      }
    };
    window.addEventListener("keydown", keydown);
    return () => {
      delete document.documentElement.dataset.directionalNavigation;
      window.removeEventListener("keydown", keydown);
    };
  }, [enabled]);
  return (
    <DirectionalNavigation.Provider value={enabled}>
      {children}
    </DirectionalNavigation.Provider>
  );
}
