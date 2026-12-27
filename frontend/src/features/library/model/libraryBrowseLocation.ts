/** URLSearchParams has already decoded the outer query; preserve Plex's key verbatim. */
export function readLibraryBrowseLocation(params: URLSearchParams) {
  const key = params.get("bkey");
  const empty = { key, props: undefined, invalid: false };
  const invalid = { ...empty, invalid: true };
  if (key === null) return empty;
  if (
    !key.startsWith("/") ||
    key.startsWith("//") ||
    /[\\#]/.test(key) ||
    [...key].some((character) => character.charCodeAt(0) < 32)
  )
    return invalid;
  const value = params.get("bprops");
  if (value === null) return empty;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed) &&
      Object.values(parsed).every(
        (entry) =>
          typeof entry === "string" ||
          typeof entry === "boolean" ||
          (typeof entry === "number" && Number.isFinite(entry)),
      )
    )
      return {
        key,
        props: parsed as Record<string, string | number | boolean>,
        invalid: false,
      };
  } catch {
    // Invalid filters must not silently become an unfiltered request.
  }
  return invalid;
}
