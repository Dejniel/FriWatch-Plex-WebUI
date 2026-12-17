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
  leafFocusTargets,
  moveFocus,
  ownsKeyboardInput,
  primaryFocus,
  spatialFocusTarget,
} from "shared/lib/focusNavigation";
import {
  createNavigationRegistry,
  isFocusDirection,
  keyboardNavigationCommand,
  type NavigationCommand,
  type NavigationHandler,
  type NavigationSource,
} from "shared/lib/navigationCommands";
import { observeGamepadInput, type GamepadMode } from "shared/lib/gamepadInput";
import { activateControl, navigateWidget } from "shared/lib/navigationWidgets";

const DirectionalNavigation = createContext({
  enabled: false,
  keyboardEnabled: false,
  active: false,
  inputMode: "pointer" as "pointer" | NavigationSource,
  register:
    (_element: HTMLElement, _handler: NavigationHandler): (() => void) =>
    () => {},
  registerCommand:
    (_command: NavigationCommand, _handler: NavigationHandler): (() => void) =>
    () => {},
});
export const useDirectionalNavigation = () => useContext(DirectionalNavigation);

/** Commands such as pause belong to the active media session, including its overlays. */
export function useNavigationCommand(
  command: NavigationCommand,
  handler: NavigationHandler,
) {
  const { registerCommand } = useDirectionalNavigation();
  useLayoutEffect(
    () => registerCommand(command, handler),
    [command, handler, registerCommand],
  );
}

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
      setInputMode(source);
      if (registry.handleCommand(command, { source, target: activeElement }))
        return true;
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
      if (isFocusDirection(command) && navigateWidget(activeElement, command))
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
      const origin =
        activeElement !== scope &&
        !activeElement.hasAttribute("data-nav-collection")
          ? activeElement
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
    const lifetime = new AbortController();
    const routed = new WeakSet<KeyboardEvent>();
    const pressed = new Set<string>();
    const consume = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    const activeElement = () =>
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : document.body;
    const readCommand = (event: KeyboardEvent) => {
      const target = activeElement();
      return ownsKeyboardInput(target)
        ? null
        : keyboardNavigationCommand(
            event,
            target,
            keyboardEnabled,
            registry.hasCommand("playPause"),
          );
    };
    const keydown = (event: KeyboardEvent, command = readCommand(event)) => {
      setInputMode("keyboard");
      if (!command) return;
      const key = event.code || event.key;
      if (latestSend.current(command, "keyboard")) {
        if (!isFocusDirection(command)) pressed.add(key);
        consume(event);
      }
    };
    const capture = (event: KeyboardEvent) => {
      // A held action stays owned even after it opens a menu or focuses an editor.
      if (event.repeat && pressed.has(event.code || event.key)) {
        consume(event);
        return;
      }
      const command = readCommand(event);
      if (!command) return;
      // Owned regions receive commands before native widget/player key handlers.
      if (
        command === "playPause" ||
        registry.hasScope(activeElement(), activeFocusScope())
      ) {
        routed.add(event);
        keydown(event, command);
      }
    };
    const bubble = (event: KeyboardEvent) => {
      if (!routed.has(event)) keydown(event);
    };
    const keyup = (event: KeyboardEvent) => {
      if (pressed.delete(event.code || event.key)) consume(event);
    };
    window.addEventListener("keydown", capture, {
      capture: true,
      signal: lifetime.signal,
    });
    window.addEventListener("keydown", bubble, { signal: lifetime.signal });
    window.addEventListener("keyup", keyup, {
      capture: true,
      signal: lifetime.signal,
    });
    window.addEventListener("blur", () => pressed.clear(), {
      signal: lifetime.signal,
    });
    window.addEventListener("pointerdown", () => setInputMode("pointer"), {
      capture: true,
      signal: lifetime.signal,
    });
    return () => lifetime.abort();
  }, [keyboardEnabled, registry]);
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
      keyboardEnabled,
      active,
      inputMode,
      register: registry.register,
      registerCommand: registry.registerCommand,
    }),
    [active, gamepad, inputMode, keyboardEnabled, registry],
  );
  return (
    <DirectionalNavigation.Provider value={value}>
      {children}
    </DirectionalNavigation.Provider>
  );
}
