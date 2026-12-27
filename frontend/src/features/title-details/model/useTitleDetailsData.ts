import { useQuery } from "@tanstack/react-query";
import {
  getActiveServerScope,
  useActiveServerScope,
  useAuthSession,
} from "features/session/model";
import { serverQueryClient } from "shared/api/queryClient";
import {
  type MediaMetadata,
  getTrackChoices,
  mediaMetadataQueryOptions,
  mediaGuidQueryOptions,
  discoverTitleQueryOptions,
  getPlexTitleIdentity,
  mediaLoadFailure,
  MediaNotFoundError,
} from "entities/media/model";
import { type Dispatch, type SetStateAction, useCallback } from "react";
import { useTitleEpisodes } from "./useTitleEpisodes";

export function trackLanguages(data: MediaMetadata, streamType: 2 | 3) {
  return Array.from(
    new Set(
      getTrackChoices(data, streamType)
        .map(({ stream }) => stream.language || stream.displayTitle)
        .filter((language): language is string => Boolean(language)),
    ),
  );
}

export function useTitleDetailsData(
  mediaID: string | null,
  plexGuid: string | null,
) {
  const scope = useActiveServerScope();
  const revision = useAuthSession((state) => state.revision);
  const ready = Boolean(scope.serverId && scope.profileKey);
  const localRequested = mediaID !== null;
  const selected = localRequested || plexGuid !== null;
  const validGuid = getPlexTitleIdentity(plexGuid);
  const invalid = localRequested ? !mediaID?.trim() : selected && !validGuid;
  const metadataOptions = mediaMetadataQueryOptions(scope, mediaID ?? "");
  const metadata = useQuery(
    { ...metadataOptions, enabled: ready && localRequested && !invalid },
    serverQueryClient,
  );
  const resolution = useQuery(
    {
      ...mediaGuidQueryOptions(scope, plexGuid ?? ""),
      enabled: ready && !localRequested && Boolean(validGuid),
    },
    serverQueryClient,
  );
  const discoverRequested =
    !localRequested &&
    Boolean(validGuid) &&
    resolution.isSuccess &&
    !resolution.data;
  const discover = useQuery(
    {
      ...discoverTitleQueryOptions(scope.profileKey, plexGuid ?? ""),
      enabled: ready && discoverRequested,
    },
    serverQueryClient,
  );
  const request = localRequested
    ? metadata
    : discoverRequested
      ? discover
      : resolution;
  const error = invalid ? new MediaNotFoundError() : request.error;
  const problem = error ? mediaLoadFailure(error) : null;
  const canRetainData = !problem || problem.kind === "failed";
  const data = localRequested && canRetainData ? metadata.data : undefined;
  const discoverTitle =
    discoverRequested && canRetainData ? discover.data : undefined;
  const resolvedRatingKey =
    !localRequested && canRetainData
      ? (resolution.data?.ratingKey.toString() ?? null)
      : null;
  const episodeBrowser = useTitleEpisodes(data);
  const isShow = data?.type === "show";
  const firstEpisodeId = episodeBrowser.episodes[0]?.ratingKey;
  const episodeMetadata = useQuery(
    {
      ...mediaMetadataQueryOptions(scope, firstEpisodeId ?? ""),
      enabled: ready && isShow && Boolean(firstEpisodeId),
    },
    serverQueryClient,
  );
  const tracks =
    data?.type === "movie" ? data : isShow ? episodeMetadata.data : undefined;
  const trackList = (type: 2 | 3) =>
    tracks
      ? trackLanguages(tracks, type)
      : isShow &&
          ((!episodeBrowser.loading && episodeBrowser.episodes.length === 0) ||
            episodeMetadata.isError)
        ? []
        : null;
  const setData = useCallback<
    Dispatch<SetStateAction<MediaMetadata | undefined>>
  >(
    (update) => {
      if (!mediaID) return;
      const active = getActiveServerScope();
      if (
        active?.serverId !== scope.serverId ||
        active?.profileKey !== scope.profileKey ||
        useAuthSession.getState().revision !== revision
      )
        return;
      const key = mediaMetadataQueryOptions(scope, mediaID ?? "").queryKey;
      void serverQueryClient.cancelQueries({ queryKey: key, exact: true });
      serverQueryClient.setQueryData<MediaMetadata>(key, update);
    },
    [scope, mediaID, revision],
  );
  return {
    data,
    discoverTitle,
    episodeBrowser,
    languages: trackList(2),
    subtitles: trackList(3),
    failure: data || discoverTitle ? null : problem,
    refreshError:
      (data || discoverTitle) && problem
        ? { message: problem.description }
        : null,
    retry: () => request.refetch(),
    loading:
      selected && !invalid && (request.isPending || Boolean(resolvedRatingKey)),
    resolvedRatingKey,
    setData,
  };
}
