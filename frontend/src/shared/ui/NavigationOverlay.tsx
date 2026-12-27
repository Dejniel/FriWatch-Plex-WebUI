import {
  Dialog,
  Drawer,
  Menu,
  Popover,
  type DialogProps,
  type DrawerProps,
  type MenuProps,
  type PopoverProps,
} from "@mui/material";
import { useForkRef } from "@mui/material/utils";
import { forwardRef, useLayoutEffect, useState } from "react";
import {
  useDirectionalNavigation,
  useNavigationScope,
} from "./DirectionalNavigation";
import {
  canFocus,
  focusableElements,
  leafFocusTargets,
  moveFocus,
} from "shared/lib/focusNavigation";

type BackAction = { onNavigationBack?: () => void };

export const NavigationDrawer = forwardRef<
  HTMLDivElement,
  DrawerProps & BackAction
>(function NavigationDrawer({ onNavigationBack, ...props }, ref) {
  const root = useOverlayBack(
    onNavigationBack ?? (() => props.onClose?.({}, "escapeKeyDown")),
  );
  return (
    <Drawer
      {...props}
      inert={
        props.inert || (props.open === false && props.variant !== "permanent")
      }
      ref={useForkRef(root, ref)}
    />
  );
});

function useOverlayBack(close: () => void) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const { inputMode, active: navigationActive } = useDirectionalNavigation();
  useLayoutEffect(() => {
    if (
      !root ||
      !navigationActive ||
      inputMode === "pointer" ||
      !canFocus(root)
    )
      return;
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      root.contains(active) &&
      (active.tabIndex >= 0 ||
        active.matches('[role="menuitem"],[role="option"]'))
    )
      return;
    const preferred = root.querySelector<HTMLElement>("[data-nav-initial]");
    const first =
      preferred && canFocus(preferred)
        ? preferred
        : leafFocusTargets(focusableElements(root))[0];
    if (first) moveFocus(first);
  }, [root, inputMode, navigationActive]);
  useNavigationScope(
    () => root,
    (command) => {
      if (command !== "back") return false;
      close();
      return true;
    },
  );
  return setRoot;
}

/** Use the existing MUI close contract and focus restoration for controller Back. */
export const NavigationDialog = forwardRef<
  HTMLDivElement,
  DialogProps & BackAction
>(function NavigationDialog({ onNavigationBack, ...props }, ref) {
  const root = useOverlayBack(
    onNavigationBack ?? (() => props.onClose?.({}, "escapeKeyDown")),
  );
  return (
    <Dialog
      {...props}
      inert={props.inert || !props.open}
      ref={useForkRef(root, ref)}
    />
  );
});

export const NavigationMenu = forwardRef<
  HTMLDivElement,
  MenuProps & BackAction
>(function NavigationMenu({ onNavigationBack, ...props }, ref) {
  const root = useOverlayBack(
    onNavigationBack ?? (() => props.onClose?.({}, "escapeKeyDown")),
  );
  return (
    <Menu
      {...props}
      inert={props.inert || !props.open}
      ref={useForkRef(root, ref)}
    />
  );
});

export const NavigationPopover = forwardRef<
  HTMLDivElement,
  PopoverProps & BackAction
>(function NavigationPopover({ onNavigationBack, ...props }, ref) {
  const root = useOverlayBack(
    onNavigationBack ?? (() => props.onClose?.({}, "escapeKeyDown")),
  );
  return (
    <Popover
      {...props}
      inert={props.inert || !props.open}
      ref={useForkRef(root, ref)}
    />
  );
});
