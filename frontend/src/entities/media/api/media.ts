import type { MediaMetadata } from "plex/media";
import { plexClient, getXPlexProps } from "features/session/model";
import { queryBuilder } from "shared/lib/query";
import { getIncludeProps } from "../model/mediaIncludes";
import {
  readMediaContainer,
  readMediaMetadata,
  readDirectoryMetadata,
} from "./mediaMetadata";
import { PlexResponseError } from "shared/api/plexResponse";
import type { PlexClient } from "shared/api/PlexClient";
import { MediaNotFoundError } from "../model/mediaLoadFailure";
import { isLocalMediaMatch } from "../model/mediaAvailability";

async function getMediaContainer(path: string, signal?: AbortSignal) {
  return readMediaContainer(await plexClient.get<unknown>(path, signal));
}

/** Resolve compact native search results together, without per-hit reads. */
export async function getMediaMetadataBatch(
  ids: readonly string[],
  signal?: AbortSignal,
  client: PlexClient = plexClient,
): Promise<MediaMetadata[]> {
  if (!ids.length) return [];
  const expected = new Set(ids);
  const container = readMediaContainer(
    await client.get(
      `/library/metadata/${[...expected].map(encodeURIComponent).join(",")}`,
      signal,
    ),
  );
  const items = [
    ...container.Metadata.map((item) => readMediaMetadata(item)),
    ...container.Directory.flatMap((item) => {
      const metadata = readDirectoryMetadata(item);
      return metadata ? [metadata] : [];
    }),
  ];
  const seen = new Set<string>();
  for (const item of items) {
    if (!expected.has(item.ratingKey) || seen.has(item.ratingKey))
      throw new PlexResponseError("media metadata");
    seen.add(item.ratingKey);
  }
  return items;
}

export async function getMediaMetadata(
  id: string,
  signal?: AbortSignal,
): Promise<MediaMetadata> {
  if (!id) throw new Error("No media item was selected.");
  const container = await getMediaContainer(
    `/library/metadata/${encodeURIComponent(id)}?${queryBuilder({
      ...getIncludeProps(),
      ...getXPlexProps(),
    })}`,
    signal,
  );
  const item = container.Metadata.length
    ? readMediaMetadata(container.Metadata[0], id)
    : container.Directory.map(readDirectoryMetadata).find(Boolean);
  if (!item) throw new MediaNotFoundError();
  if (item.ratingKey !== id) throw new PlexResponseError("media metadata");
  return item;
}

export async function getMediaChildren(
  id: string,
  signal?: AbortSignal,
): Promise<MediaMetadata[]> {
  const container = await getMediaContainer(
    `/library/metadata/${encodeURIComponent(id)}/children?${queryBuilder({
      ...getIncludeProps(),
      ...getXPlexProps(),
    })}`,
    signal,
  );
  return [
    ...container.Metadata.map((item) => readMediaMetadata(item)),
    ...container.Directory.flatMap((item) => {
      const metadata = readDirectoryMetadata(item);
      return metadata ? [metadata] : [];
    }),
  ];
}

export async function getMediaByGuid(
  guid: string,
  signal?: AbortSignal,
): Promise<MediaMetadata | null> {
  const container = await getMediaContainer(
    `/library/all?${queryBuilder({
      guid,
      includeExternalMedia: 0,
      includeMeta: 1,
      includeMarkerCounts: 1,
      includeRelated: 1,
    })}`,
    signal,
  );
  return (
    container.Metadata.map((row) => readMediaMetadata(row)).find(
      (item) => item.guid === guid && isLocalMediaMatch(item),
    ) ?? null
  );
}
