import { mediaStreamFacts } from "./mediaStreams";
import { formatMediaBitrate, mediaFileFacts } from "./mediaFiles";

it("separates the file's total bitrate from the selected stream's bitrate", () => {
  expect(
    mediaFileFacts({
      bitrate: 12_500,
      audioCodec: "aac",
      Part: [{ Stream: [{ streamType: 2, codec: "aac" }] }],
    }),
  ).toContainEqual(["Overall bitrate", "12.5 Mb/s"]);
  expect(mediaStreamFacts({ streamType: 2, codec: "aac" })).toContainEqual([
    "Bitrate",
    "Not provided by Plex",
  ]);
  expect(mediaStreamFacts({ streamType: 2, bitrate: 640 })).toContainEqual([
    "Bitrate",
    "640 kb/s",
  ]);
  expect(formatMediaBitrate(0)).toBeNull();
});

it("shows video parameters from the actual track, including fractional frame rate and index zero", () => {
  const facts = Object.fromEntries(
    mediaStreamFacts({
      streamType: 1,
      index: 0,
      codec: "hevc",
      profile: "main 10",
      width: 3840,
      height: 2160,
      codedWidth: 3840,
      codedHeight: 2176,
      bitDepth: 10,
      frameRate: 23.976,
      bitrate: 22_500,
      chromaSubsampling: "4:2:0",
      refFrames: 0,
    }),
  );
  expect(facts).toMatchObject({
    Codec: "HEVC",
    "Stream index": "0",
    Profile: "main 10",
    Resolution: "3840 × 2160",
    "Coded resolution": "3840 × 2176",
    "Bit depth": "10-bit",
    "Frame rate": "23.976 fps",
    Bitrate: "22.5 Mb/s",
    "Chroma subsampling": "4:2:0",
    "Reference frames": "0",
  });
  expect(facts).not.toHaveProperty("Language");
});

it("shows language, channels, layout, sample rate, profile and track title for audio", () => {
  expect(
    Object.fromEntries(
      mediaStreamFacts({
        streamType: 2,
        codec: "dca",
        language: "English",
        languageTag: "en",
        channels: 6,
        audioChannelLayout: "5.1(side)",
        samplingRate: 44100,
        profile: "DTS-HD MA",
        title: "Director commentary",
        bitDepth: 24,
      }),
    ),
  ).toMatchObject({
    Language: "English (en)",
    Channels: "6",
    "Channel layout": "5.1(side)",
    "Sample rate": "44.1 kHz",
    Profile: "DTS-HD MA",
    Title: "Director commentary",
    "Bit depth": "24-bit",
  });
});

it("keeps absent language and audio properties distinct from an invented stereo/default track", () => {
  const facts = Object.fromEntries(mediaStreamFacts({ streamType: 2 }));
  expect(facts).toEqual({
    Codec: "Unknown",
    Language: "Unknown",
    Bitrate: "Not provided by Plex",
  });
  expect(
    mediaStreamFacts({ streamType: 2, languageCode: "pol" }),
  ).toContainEqual(["Language", "pol"]);
});

it("distinguishes embedded subtitles, external subtitles and an unknown source without displaying URLs", () => {
  expect(
    mediaStreamFacts({ streamType: 3, codec: "srt", index: 4 }),
  ).toContainEqual(["Source", "Embedded"]);
  const external = mediaStreamFacts({
    streamType: 3,
    codec: "ass",
    key: "/library/streams/5?X-Plex-Token=private-example",
  });
  expect(external).toContainEqual(["Source", "External"]);
  expect(external).toContainEqual(["Format", "ASS"]);
  expect(JSON.stringify(external)).not.toContain("private-example");
  expect(mediaStreamFacts({ streamType: 3 })).toContainEqual([
    "Source",
    "Not provided by Plex",
  ]);
});

it("does not infer absent subtitles or flatten all languages into the file summary", () => {
  const facts = Object.fromEntries(
    mediaFileFacts({
      videoCodec: "h264",
      audioCodec: "aac",
      Part: [
        {
          Stream: [
            { streamType: 2, language: "English" },
            { streamType: 2, language: "Polish" },
          ],
        },
      ],
    }),
  );
  expect(facts).not.toHaveProperty("Subtitles");
  expect(facts).not.toHaveProperty("Audio format");
  expect(facts).not.toHaveProperty("Audio");
});
