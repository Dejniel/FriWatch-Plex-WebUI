import {
  Select,
  Slider,
  type SelectProps,
  type SliderProps,
} from "@mui/material";
import { useForkRef } from "@mui/material/utils";
import { useRef, useState } from "react";
import { isFocusDirection } from "shared/lib/navigationCommands";
import { useNavigationScope } from "./DirectionalNavigation";

/** Directional keyboard and controller input share the widget's value/open callbacks. */
type NavigationSelectProps<Value> = Omit<
  SelectProps<Value>,
  "onOpen" | "onClose"
> & { onOpen?: () => void; onClose?: () => void };
export function NavigationSelect<Value = unknown>(
  props: NavigationSelectProps<Value>,
) {
  const root = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<HTMLDivElement | null>(null);
  const [opened, setOpened] = useState(props.defaultOpen ?? false);
  const open = props.open ?? opened;
  const close = () => {
    setOpened(false);
    props.onClose?.();
  };
  useNavigationScope(root, (command) => {
    if (command !== "accept" || props.disabled || props.native) return false;
    if (open) close();
    else {
      setOpened(true);
      props.onOpen?.();
    }
    return true;
  });
  useNavigationScope(
    () => menu,
    (command) => {
      if (command !== "back") return false;
      close();
      return true;
    },
  );
  const ref = useForkRef(root, props.ref);
  const menuRef = useForkRef(setMenu, props.MenuProps?.ref);
  if (props.native) return <Select {...props} ref={ref} />;
  return (
    <Select
      {...props}
      ref={ref}
      open={open}
      onOpen={() => {
        setOpened(true);
        props.onOpen?.();
      }}
      onClose={close}
      MenuProps={{
        ...props.MenuProps,
        inert: props.MenuProps?.inert || !open,
        ref: menuRef,
        onClose: (event, reason) => {
          close();
          props.MenuProps?.onClose?.(event, reason);
        },
      }}
    />
  );
}

// FormControl uses this identity to initialize filled/adorned label state.
NavigationSelect.muiName = Select.muiName;

export function NavigationSlider(
  props: Omit<SliderProps, "value" | "defaultValue"> & {
    value: number | number[];
  },
) {
  const root = useRef<HTMLElement>(null);
  useNavigationScope(root, (command, input) => {
    if (!isFocusDirection(command) || props.disabled) return false;
    const vertical = props.orientation === "vertical";
    if (
      vertical
        ? command === "left" || command === "right"
        : command === "up" || command === "down"
    )
      return false;
    const current = props.value;
    const thumb = Number(input.target.getAttribute("data-index") ?? 0);
    const value = Array.isArray(current) ? current[thumb] : current;
    const sign = command === "left" || command === "down" ? -1 : 1;
    const marks: number[] = Array.isArray(props.marks)
      ? props.marks.map((mark) => mark.value).sort((a, b) => a - b)
      : [];
    const candidate =
      props.step === null
        ? ((sign > 0
            ? marks.find((mark) => mark > value)
            : marks
                .slice()
                .reverse()
                .find((mark) => mark < value)) ?? value)
        : Number((value + sign * (props.step ?? 1)).toFixed(8));
    const next = Math.max(
      props.min ?? 0,
      Math.min(props.max ?? 100, candidate),
    );
    const result = Array.isArray(current)
      ? current
          .map((item, index) => (index === thumb ? next : item))
          .sort((a, b) => a - b)
      : next;
    const event = new Event("change");
    props.onChange?.(event, result, thumb);
    props.onChangeCommitted?.(event, result);
    return true;
  });
  return <Slider {...props} ref={useForkRef(root, props.ref)} />;
}
