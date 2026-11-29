import type { MediaMetadata, MediaRendition } from "plex/media";

export function supportsMediaFiles(item: { ratingKey: string; type: string }) {
  return (
    /^\d+$/.test(item.ratingKey) &&
    ["movie", "episode", "track", "photo", "clip"].includes(item.type)
  );
}

/** File inventory groups all parts of a rendition, including multipart movies. */
export function mediaFileVersions(data: Pick<MediaMetadata, "Media">) {
  return (data.Media ?? []).map((media, index) => ({
    media,
    label: `Version ${index + 1}`,
    parts: media.Part ?? [],
  }));
}
export type MediaFileVersion = ReturnType<typeof mediaFileVersions>[number];

/** An item's own files take precedence over optional container locations. */
export function mediaSourcePaths(
  data: Pick<MediaMetadata, "Media" | "Location">,
) {
  const files = [
    ...new Set(
      mediaFileVersions(data)
        .flatMap((version) => version.parts)
        .flatMap((part) => (part.file?.trim() ? [part.file] : [])),
    ),
  ];
  return files.length
    ? files.map((path) => ({ kind: "file" as const, path }))
    : [...new Set((data.Location ?? []).map((location) => location.path))].map(
        (path) => ({ kind: "folder" as const, path }),
      );
}

export function mediaFilename(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

export function formatMediaFileSize(bytes?: number) {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return null;
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = bytes
    ? Math.max(
        0,
        Math.min(
          Math.floor(Math.log(bytes) / Math.log(1024)),
          units.length - 1,
        ),
      )
    : 0;
  return `${(bytes / 1024 ** index).toFixed(index > 2 ? 1 : 0)} ${units[index]}`;
}

/** Plex reports both rendition and individual stream bitrates in kilobits/s. */
export function formatMediaBitrate(bitrate?: number) {
  if (bitrate === undefined || !Number.isFinite(bitrate) || bitrate <= 0)
    return null;
  return bitrate >= 1000
    ? `${(bitrate / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 })} Mb/s`
    : `${bitrate.toLocaleString("en-US")} kb/s`;
}

export function mediaFileFacts(media: MediaRendition): [string, string][] {
  const streams = (media.Part ?? []).flatMap((part) => part.Stream ?? []);
  return [
    [
      "Resolution",
      media.width && media.height ? `${media.width} × ${media.height}` : "",
    ],
    ["Video", media.videoCodec?.toUpperCase()],
    ["Dynamic range", media.videoDynamicRange],
    ["Video profile", media.videoProfile],
    ["Container", media.container?.toUpperCase()],
    ["Overall bitrate", formatMediaBitrate(media.bitrate)],
    ["Frame rate", media.videoFrameRate],
    [
      "Audio format",
      streams.some((stream) => stream.streamType === 2)
        ? ""
        : [
            media.audioCodec?.toUpperCase(),
            media.audioChannels ? `${media.audioChannels} channels` : "",
          ]
            .filter(Boolean)
            .join(" · "),
    ],
    [
      "Total size",
      media.Part?.length && media.Part.every((part) => part.size !== undefined)
        ? formatMediaFileSize(
            media.Part.reduce((size, part) => size + part.size!, 0),
          )
        : "",
    ],
    ["Camera", [media.make, media.model].filter(Boolean).join(" ")],
    ["Lens", media.lens],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
}
