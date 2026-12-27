import { PlexRequestError } from "shared/api/PlexClient";
import { PlexResponseError } from "shared/api/plexResponse";

export class MediaNotFoundError extends Error {
  constructor() {
    super("This item is no longer available in Plex.");
    this.name = "MediaNotFoundError";
  }
}

export function mediaLoadFailure(error: unknown) {
  if (
    error instanceof MediaNotFoundError ||
    (error instanceof PlexRequestError && error.status === 404)
  )
    return {
      kind: "missing" as const,
      title: "Item unavailable",
      description:
        "This item is no longer available or cannot be accessed by the active Plex profile.",
      retryable: false,
    };
  if (
    error instanceof PlexRequestError &&
    (error.status === 401 || error.status === 403)
  )
    return {
      kind: "denied" as const,
      title: "Access unavailable",
      description:
        "Plex did not allow access to this item. Check the active profile and its access to the server.",
      retryable: false,
    };
  return {
    kind: "failed" as const,
    title: "Could not load this item",
    description:
      error instanceof PlexResponseError
        ? "Plex returned an invalid response. Please try again."
        : "The request could not be completed. Check your connection and try again.",
    retryable: true,
  };
}
