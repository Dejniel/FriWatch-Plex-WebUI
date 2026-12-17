import { canFocus, type FocusDirection } from "./focusNavigation";

/** Composite widgets expose their options outside the ordinary Tab sequence. */
export function navigateWidget(active: HTMLElement, direction: FocusDirection) {
  const radio =
    active instanceof HTMLInputElement && active.type === "radio" && active.name
      ? active
      : null;
  const widget = active.closest<HTMLElement>(
    '[role="menu"],[role="listbox"],[role="tablist"],[role="radiogroup"]',
  );
  if (!widget && !radio) return false;
  const role = radio ? "radiogroup" : widget!.getAttribute("role");
  const vertical =
    role === "menu" ||
    role === "listbox" ||
    widget?.getAttribute("aria-orientation") === "vertical";
  if (
    role !== "radiogroup" &&
    (vertical
      ? direction === "left" || direction === "right"
      : direction === "up" || direction === "down")
  )
    return false;
  const options = (
    radio
      ? Array.from(
          radio.ownerDocument.querySelectorAll<HTMLInputElement>(
            'input[type="radio"]',
          ),
        ).filter(
          (option) => option.name === radio.name && option.form === radio.form,
        )
      : Array.from(
          widget!.querySelectorAll<HTMLElement>(
            '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="option"],[role="tab"],input[type="radio"],[role="radio"]',
          ),
        )
  ).filter(canFocus);
  if (!options.length) return true;
  const current = options.findIndex(
    (option) => option === active || option.contains(active),
  );
  const step = direction === "left" || direction === "up" ? -1 : 1;
  const index =
    current < 0
      ? step > 0
        ? 0
        : options.length - 1
      : (current + step + options.length) % options.length;
  const next = options[index];
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (role === "tablist" || role === "radiogroup") next.click();
  return true;
}

export function activateControl(active: HTMLElement) {
  if (!canFocus(active)) return false;
  const control = active.closest<HTMLElement>(
    'a[href],button,input,select,[role="button"],[role="checkbox"],[role="switch"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="option"],[role="tab"],[role="combobox"]',
  );
  if (!control || !canFocus(control)) return false;
  control.click();
  return true;
}
