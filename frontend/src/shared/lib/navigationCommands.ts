import type { FocusDirection } from "./focusNavigation";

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

/** Handlers belong to mounted DOM scopes; nested overlays never reach the page beneath. */
export function createNavigationRegistry() {
  const handlers = new Map<HTMLElement, NavigationHandler>();
  return {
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
