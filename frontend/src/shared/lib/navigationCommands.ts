import {
  focusDirection,
  primaryFocus,
  type FocusDirection,
} from "./focusNavigation";

export type NavigationCommand =
  FocusDirection | "accept" | "back" | "context" | "playPause";
export type NavigationSource = "keyboard" | "gamepad";
export interface NavigationInput {
  source: NavigationSource;
  target: HTMLElement;
}
export type NavigationHandler = (
  command: NavigationCommand,
  input: NavigationInput,
) => boolean;
export const isFocusDirection = (
  command: NavigationCommand,
): command is FocusDirection =>
  command === "left" ||
  command === "right" ||
  command === "up" ||
  command === "down";

export function keyboardNavigationCommand(
  event: KeyboardEvent,
  target: HTMLElement,
  enabled: boolean,
  pauseAvailable: boolean,
): NavigationCommand | null {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey
  )
    return null;
  if (event.key === " " && !event.shiftKey && pauseAvailable)
    return "playPause";
  if (!enabled) return null;
  const direction = focusDirection(event);
  if (direction) return direction;
  if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
    return "context";
  if (event.shiftKey) return null;
  if (event.key === "Escape") return "back";
  if (event.key === "Enter") return "accept";
  if (event.key === " ") {
    const item = target.closest<HTMLElement>("[data-nav-item]");
    if (
      item &&
      !target.matches('button,input,select,[role="button"]') &&
      primaryFocus(item) === target &&
      item.querySelector("[data-nav-context]")
    )
      return "context";
  }
  return null;
}

/** Handlers belong to mounted DOM scopes; nested overlays never reach the page beneath. */
export function createNavigationRegistry() {
  const handlers = new Map<HTMLElement, NavigationHandler>();
  const commands = new Map<NavigationCommand, Set<NavigationHandler>>();
  return {
    registerCommand(command: NavigationCommand, handler: NavigationHandler) {
      const owners = commands.get(command) ?? new Set<NavigationHandler>();
      commands.set(command, owners);
      owners.add(handler);
      return () => {
        owners.delete(handler);
        if (!owners.size) commands.delete(command);
      };
    },
    hasCommand(command: NavigationCommand) {
      return Boolean(commands.get(command)?.size);
    },
    handleCommand(command: NavigationCommand, input: NavigationInput) {
      return [...(commands.get(command) ?? [])]
        .reverse()
        .some((handler) => handler(command, input));
    },
    hasScope(target: HTMLElement, boundary: HTMLElement) {
      for (
        let element: HTMLElement | null = target;
        element && boundary.contains(element);
        element = element.parentElement
      ) {
        if (handlers.has(element)) return true;
        if (element === boundary) break;
      }
      return false;
    },
    register(element: HTMLElement, handler: NavigationHandler) {
      handlers.set(element, handler);
      return () => {
        if (handlers.get(element) === handler) handlers.delete(element);
      };
    },
    handle(
      command: NavigationCommand,
      input: NavigationInput,
      boundary: HTMLElement,
    ) {
      for (
        let element: HTMLElement | null = input.target;
        element && boundary.contains(element);
        element = element.parentElement
      ) {
        if (handlers.get(element)?.(command, input)) return true;
        if (element === boundary) break;
      }
      return false;
    },
  };
}
