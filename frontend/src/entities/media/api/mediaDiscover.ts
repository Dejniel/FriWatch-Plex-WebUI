import axios from "axios";
import { AuthStorage, useAuthSession } from "features/session/model";
import { PlexRequestError } from "shared/api/PlexClient";
import {
  plexArray,
  plexContainer,
  plexObject,
  plexInteger,
  PlexResponseError,
} from "shared/api/plexResponse";
import { getPlexTitleIdentity } from "../model/mediaIdentity";
import { MediaNotFoundError } from "../model/mediaLoadFailure";
import { readDiscoverTitle } from "./mediaTitle";

export function readDiscoverTitleResponse(value: unknown, guid: string) {
  const identity = getPlexTitleIdentity(guid);
  if (!identity) throw new MediaNotFoundError();
  const resource = "Discover title";
  const container = plexContainer(value, resource);
  const rows = plexArray(container.Metadata, resource);
  if (
    ["size", "totalSize"].some(
      (key) =>
        container[key] !== undefined &&
        plexInteger(container[key], resource) !== rows.length,
    ) ||
    (container.offset !== undefined &&
      plexInteger(container.offset, resource) !== 0)
  )
    throw new PlexResponseError(resource);
  if (!rows.length && (container.size === 0 || container.totalSize === 0))
    throw new MediaNotFoundError();
  if (rows.length !== 1) throw new PlexResponseError(resource);
  const row = plexObject(rows[0], resource);
  if (row.ratingKey !== identity.id || row.type !== identity.type)
    throw new PlexResponseError(resource);
  // Discover may omit guid; the checked ratingKey and type identify this title.
  const title = readDiscoverTitle({ ...row, guid: row.guid ?? guid });
  if (title.guid !== guid) throw new PlexResponseError(resource);
  return title;
}

export async function getDiscoverTitle(guid: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const identity = getPlexTitleIdentity(guid);
  if (!identity) throw new MediaNotFoundError();
  const token = AuthStorage.getProfileAccountToken();
  const revision = useAuthSession.getState().revision;
  if (!token || useAuthSession.getState().status !== "ready")
    throw new PlexRequestError(401, null);
  const response = await axios
    .get<unknown>(
      `https://discover.provider.plex.tv/library/metadata/${encodeURIComponent(identity.id)}`,
      {
        headers: { "X-Plex-Token": token, Accept: "application/json" },
        signal,
        timeout: 20_000,
      },
    )
    .catch((error: unknown) => {
      signal?.throwIfAborted();
      if (axios.isAxiosError(error) && error.response)
        throw new PlexRequestError(error.response.status, error.response.data);
      // Axios errors retain request headers; credentials must not enter Query data.
      throw new Error(
        "Plex Discover could not load this title. Please try again.",
      );
    });
  signal?.throwIfAborted();
  if (
    useAuthSession.getState().revision !== revision ||
    useAuthSession.getState().status !== "ready" ||
    AuthStorage.getProfileAccountToken() !== token
  )
    throw new Error("The active Plex profile changed.");
  return readDiscoverTitleResponse(response.data, guid);
}
