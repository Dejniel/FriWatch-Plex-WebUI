import type { MediaStream } from "plex/media";
import { formatMediaBitrate } from "./mediaFiles";

/** Facts belong to this stream only; file-wide values cannot fill missing track data. */
export function mediaStreamFacts(stream: MediaStream): [string, string][] {
  const code = stream.languageTag || stream.languageCode;
  const language = stream.language
    ? `${stream.language}${code && code !== stream.language ? ` (${code})` : ""}`
    : code || "Unknown";
  const number = (value: number) =>
    value.toLocaleString("en-US", { maximumFractionDigits: 3 });
  const facts: [string, string | undefined | null][] = [
    [
      stream.streamType === 3 ? "Format" : "Codec",
      stream.codec?.toUpperCase() || "Unknown",
    ],
    ["Title", stream.title],
    [
      "Language",
      stream.streamType !== 1 || stream.language || code ? language : undefined,
    ],
    [
      "Stream index",
      stream.index === undefined ? undefined : String(stream.index),
    ],
    ["Profile", stream.profile],
  ];
  if (stream.streamType === 1)
    facts.push(
      [
        "Resolution",
        stream.width && stream.height
          ? `${stream.width} × ${stream.height}`
          : undefined,
      ],
      [
        "Coded resolution",
        stream.codedWidth && stream.codedHeight
          ? `${stream.codedWidth} × ${stream.codedHeight}`
          : undefined,
      ],
      [
        "Frame rate",
        stream.frameRate ? `${number(stream.frameRate)} fps` : undefined,
      ],
      ["Scan type", stream.scanType],
      ["Chroma subsampling", stream.chromaSubsampling],
      ["Chroma location", stream.chromaLocation],
      [
        "Codec level",
        stream.level === undefined ? undefined : String(stream.level),
      ],
      [
        "Reference frames",
        stream.refFrames === undefined ? undefined : String(stream.refFrames),
      ],
    );
  if (stream.streamType === 2)
    facts.push(
      ["Channels", stream.channels ? String(stream.channels) : undefined],
      ["Channel layout", stream.audioChannelLayout],
      [
        "Sample rate",
        stream.samplingRate
          ? `${number(stream.samplingRate / 1000)} kHz`
          : undefined,
      ],
    );
  if (stream.streamType !== 3)
    facts.push(
      ["Bitrate", formatMediaBitrate(stream.bitrate) || "Not provided by Plex"],
      ["Bit depth", stream.bitDepth ? `${stream.bitDepth}-bit` : undefined],
    );
  if (stream.streamType === 3)
    facts.push([
      "Source",
      stream.key || stream.sourceKey
        ? "External"
        : stream.index === undefined
          ? "Not provided by Plex"
          : "Embedded",
    ]);
  return facts.filter((entry): entry is [string, string] => Boolean(entry[1]));
}
