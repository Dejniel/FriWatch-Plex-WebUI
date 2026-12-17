import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FormControl,
  InputLabel,
  MenuItem,
  Rating,
  TextField,
} from "@mui/material";
import AppProviders from "./AppProviders";
import { DirectionalNavigationProvider } from "shared/ui/DirectionalNavigation";
import { NavigationSelect } from "shared/ui/NavigationWidgets";
import AppDialog from "shared/ui/AppDialog";

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 200, 40),
  );
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([
    new DOMRect(0, 0, 200, 40),
  ] as unknown as DOMRectList);
  vi.stubGlobal("scrollTo", () => {});
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps a filled Select label floated on its first render", () => {
  const markup = renderToStaticMarkup(
    <FormControl>
      <InputLabel id="format-label">Format</InputLabel>
      <NavigationSelect labelId="format-label" label="Format" value="one">
        <MenuItem value="one">One</MenuItem>
      </NavigationSelect>
    </FormControl>,
  );
  const document = new DOMParser().parseFromString(markup, "text/html");
  expect(document.querySelector("label")?.getAttribute("data-shrink")).toBe(
    "true",
  );
});

it("opens TextField select through the shared navigation inside dialogs", async () => {
  const change = vi.fn();
  await act(async () =>
    root.render(
      <AppProviders>
        <DirectionalNavigationProvider enabled>
          <AppDialog open title="Edit" onClose={() => {}}>
            <TextField select label="Format" value="one" onChange={change}>
              <MenuItem value="one">One</MenuItem>
              <MenuItem value="two">Two</MenuItem>
            </TextField>
          </AppDialog>
        </DirectionalNavigationProvider>
      </AppProviders>,
    ),
  );
  const select = document.querySelector<HTMLElement>('[role="combobox"]')!;
  await act(async () => select.focus());
  await act(async () =>
    select.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(document.querySelector('[role="listbox"]')).not.toBeNull();
  for (const [type, key] of [
    ["keyup", "Enter"],
    ["keydown", "ArrowDown"],
    ["keyup", "ArrowDown"],
    ["keydown", "Enter"],
    ["keyup", "Enter"],
  ]) {
    await act(async () =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent(type, { key, bubbles: true, cancelable: true }),
      ),
    );
  }
  expect(change).toHaveBeenCalledOnce();
  expect(change.mock.calls[0][0].target.value).toBe("two");
});

it.each([
  ["ArrowRight", "3"],
  ["ArrowDown", "3"],
  ["ArrowLeft", "2"],
  ["ArrowUp", "2"],
])(
  "moves and selects a native rating radio group using %s",
  async (key, value) => {
    const change = vi.fn();
    await act(async () =>
      root.render(
        <DirectionalNavigationProvider enabled>
          <AppDialog open title="Rating" onClose={() => {}}>
            <Rating
              name="review"
              defaultValue={2.5}
              precision={0.5}
              onChange={change}
            />
          </AppDialog>
        </DirectionalNavigationProvider>,
      ),
    );
    const radio = document.querySelector<HTMLInputElement>(
      'input[name="review"][value="2.5"]',
    )!;
    await act(async () => radio.focus());
    await act(async () =>
      radio.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      ),
    );
    expect((document.activeElement as HTMLInputElement).value).toBe(value);
    expect(change).toHaveBeenCalledOnce();
  },
);
