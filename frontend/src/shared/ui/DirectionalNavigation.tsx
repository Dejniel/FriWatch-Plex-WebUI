import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type RefObject,
} from "react";
import {
  activeFocusScope,
  canFocus,
  focusableElements,
  focusDirection,
  leafFocusTargets,
  moveFocus,
  ownsArrowKeys,
  primaryFocus,
  spatialFocusTarget,
} from "shared/lib/focusNavigation";
import {
  createNavigationRegistry,
  isFocusDirection,
  type NavigationCommand,
  type NavigationHandler,
  type NavigationSource,
} from "shared/lib/navigationCommands";
import { observeGamepadInput, type GamepadMode } from "shared/lib/gamepadInput";
import { activateControl, navigateWidget } from "shared/lib/navigationWidgets";

const DirectionalNavigation = createContext({
  enabled: false,
  active: false,
  inputMode: "pointer" as "pointer" | NavigationSource,
  register:
    (_element: HTMLElement, _handler: NavigationHandler): (() => void) =>
    () => {},
});
export const useDirectionalNavigation = () => useContext(DirectionalNavigation);

/** Scope handlers receive commands, regardless of which device produced them. */
export function useNavigationScope(
  root: RefObject<HTMLElement | null> | (() => HTMLElement | null),
  handler: NavigationHandler,
) {
  const { register, enabled } = useDirectionalNavigation();
  useLayoutEffect(() => {
    const element = typeof root === "function" ? root() : root.current;
    if (enabled && element) return register(element, handler);
  });
}

/** Collections own logical movement; the shell routes inputs and crosses regions. */
export function DirectionalNavigationProvider({
  enabled: keyboardEnabled,
  gamepad = "off",
  onBack,
  children,
}: PropsWithChildren<{
  enabled: boolean;
  gamepad?: GamepadMode;
  onBack?: () => void;
}>) {
  const [inputMode, setInputMode] = useState<"pointer" | NavigationSource>(
    "pointer",
  );
  const [registry] = useState(createNavigationRegistry);
  const active =
    keyboardEnabled ||
    gamepad === "on" ||
    (gamepad !== "off" && inputMode === "gamepad");
  const send = useCallback(
    (command: NavigationCommand, source: NavigationSource) => {
      const scope = activeFocusScope();
      const activeElement =
        document.activeElement instanceof HTMLElement &&
        scope.contains(document.activeElement)
          ? document.activeElement
          : scope;
      if (source === "keyboard" && ownsArrowKeys(activeElement)) return false;
      setInputMode(source);
      if (registry.handle(command, { source, target: activeElement }, scope))
        return true;
      if (command === "back") {
        // An unregistered modal still blocks navigation of the page behind it.
        if (scope !== document.body) return true;
        onBack?.();
        return true;
      }
      if (command === "context") {
        const owner =
          activeElement.closest("[data-nav-item]") ??
          (scope !== document.body ? scope : null);
        const menu = owner?.querySelector<HTMLElement>("[data-nav-context]");
        if (menu && canFocus(menu)) {
          menu.click();
          return true;
        }
        return false;
      }
      if (command === "accept" && activeElement !== scope)
        return activateControl(activeElement);
      if (!isFocusDirection(command) && command !== "accept") return false;
      if (
        source === "gamepad" &&
        isFocusDirection(command) &&
        navigateWidget(activeElement, command)
      )
        return true;
      const currentItem = activeElement.closest("[data-nav-item]");
      const candidates = leafFocusTargets(
        focusableElements(scope).filter((element) => {
          if (element === activeElement) return false;
          const item = element.closest<HTMLElement>("[data-nav-item]");
          return (
            !item || item === currentItem || primaryFocus(item) === element
          );
        }),
      );
      const origin = activeElement !== scope ? activeElement : null;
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
      const next =
        origin && isFocusDirection(command)
          ? spatialFocusTarget(
              origin.getBoundingClientRect(),
              candidates.map((element) => ({
                element,
                rect: element.getBoundingClientRect(),
              })),
              command,
            )
          : (visibleContent.find((element) =>
              element.hasAttribute("data-nav-primary"),
            ) ??
            visibleContent[0] ??
            candidates.find((element) => element.closest("main")) ??
            candidates[0]);
      if (!next) return false;
      moveFocus(next);
      return true;
    },
    [onBack, registry],
  );
  const latestSend = useRef(send);
  latestSend.current = send;

  useEffect(() => {
    if (active) document.documentElement.dataset.directionalNavigation = "true";
    else delete document.documentElement.dataset.directionalNavigation;
    if (active && (inputMode === "gamepad" || gamepad === "on"))
      document.documentElement.dataset.navigationInput = "gamepad";
    else delete document.documentElement.dataset.navigationInput;
    return () => {
      delete document.documentElement.dataset.directionalNavigation;
      delete document.documentElement.dataset.navigationInput;
    };
  }, [active, gamepad, inputMode]);
  useEffect(() => {
    const pointer = () => setInputMode("pointer");
    window.addEventListener("pointerdown", pointer, true);
    const keydown = (event: KeyboardEvent) => {
      setInputMode("keyboard");
      if (
        !keyboardEnabled ||
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const command =
        focusDirection(event) ??
        (event.key === "Escape"
          ? "back"
          : event.key === "ContextMenu" ||
              (event.shiftKey && event.key === "F10")
            ? "context"
            : !event.shiftKey && event.key === "Enter"
              ? "accept"
              : null);
      if (command && latestSend.current(command, "keyboard"))
        event.preventDefault();
    };
    window.addEventListener("keydown", keydown);
    return () => {
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("pointerdown", pointer, true);
    };
  }, [keyboardEnabled]);
  useEffect(() => {
    if (gamepad === "off") return;
    return observeGamepadInput(
      (command) => latestSend.current(command, "gamepad"),
      () => setInputMode("pointer"),
    );
  }, [gamepad]);
  const value = useMemo(
    () => ({
      enabled: keyboardEnabled || gamepad !== "off",
      active,
      inputMode,
      register: registry.register,
    }),
    [active, gamepad, inputMode, keyboardEnabled, registry],
  );
  return (
    <DirectionalNavigation.Provider value={value}>
      {children}
    </DirectionalNavigation.Provider>
  );
}
