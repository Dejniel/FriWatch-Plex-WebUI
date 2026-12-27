import { readLibraryBrowseLocation } from "./libraryBrowseLocation";

it("preserves percent escapes inside the native Plex path after reading the outer URL", () => {
  const key = "/library/sections/1/all?title=100%25&studio=A%26B";
  const props = { year: 2026, title: "100%", unwatched: true };
  expect(
    readLibraryBrowseLocation(
      new URLSearchParams({ bkey: key, bprops: JSON.stringify(props) }),
    ),
  ).toEqual({ key, props, invalid: false });
});

it("leaves a literal percent in a native key intact without decoding it again", () => {
  const key = "/library/sections/1/all?title=100%";
  expect(readLibraryBrowseLocation(new URLSearchParams({ bkey: key }))).toEqual(
    { key, props: undefined, invalid: false },
  );
});

it.each([
  "",
  "relative/path",
  "https://example.com/library/all",
  "//example.com/library/all",
  "/\\example.com",
  "/library/all#fragment",
])("rejects an invalid directory address %s", (bkey) => {
  expect(readLibraryBrowseLocation(new URLSearchParams({ bkey })).invalid).toBe(
    true,
  );
});

it.each([
  "",
  "{",
  "null",
  "[]",
  '{"year":null}',
  '{"filter":[1]}',
  '{"filter":{}}',
  '{"year":1e999}',
])("does not silently drop malformed filters %s", (bprops) => {
  expect(
    readLibraryBrowseLocation(
      new URLSearchParams({ bkey: "/library/all", bprops }),
    ).invalid,
  ).toBe(true);
});

it("ignores a stray filter parameter when no browse dialog is open", () => {
  expect(
    readLibraryBrowseLocation(new URLSearchParams({ bprops: "{" })),
  ).toEqual({ key: null, props: undefined, invalid: false });
});
