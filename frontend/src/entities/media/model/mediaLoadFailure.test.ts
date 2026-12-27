import { PlexRequestError } from "shared/api/PlexClient";
import { PlexResponseError } from "shared/api/plexResponse";
import { mediaLoadFailure, MediaNotFoundError } from "./mediaLoadFailure";

it("describes an invalid server response separately from a connection failure", () => {
  expect(mediaLoadFailure(new PlexResponseError("metadata"))).toMatchObject({
    kind: "failed",
    retryable: true,
    description: "Plex returned an invalid response. Please try again.",
  });
});

it.each([new MediaNotFoundError(), new PlexRequestError(404, {})])(
  "identifies a missing item without exposing its metadata",
  (error) => {
    expect(mediaLoadFailure(error)).toMatchObject({
      kind: "missing",
      retryable: false,
    });
  },
);
it.each([401, 403])(
  "keeps access refusal (%i) separate from absence",
  (status) => {
    expect(mediaLoadFailure(new PlexRequestError(status, {}))).toMatchObject({
      kind: "denied",
      retryable: false,
    });
  },
);
it.each([
  new Error("offline"),
  new PlexRequestError(503, {}),
  new Error("invalid metadata"),
])("offers recovery for an unsuccessful read", (error) => {
  expect(mediaLoadFailure(error)).toMatchObject({
    kind: "failed",
    retryable: true,
  });
});
