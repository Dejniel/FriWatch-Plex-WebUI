import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { MediaMetadata } from "plex/media";
import { MediaFiles } from "./MediaFiles";

let root: Root, element: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  element = document.createElement("div");
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
const facts = (element: Element) =>
  Object.fromEntries(
    [...element.querySelectorAll("dt")].map((label) => [
      label.textContent,
      label.nextElementSibling?.textContent,
    ]),
  );

it("keeps every track attached to its version and part, including identical display names", async () => {
  const data: MediaMetadata = {
    ratingKey: "1",
    title: "Movie",
    type: "movie",
    Media: [
      {
        id: 10,
        bitrate: 15000,
        Part: [
          {
            id: 20,
            file: "/Films/movie-a.mkv",
            Stream: [
              { streamType: 1, id: 1, index: 0, codec: "hevc", bitDepth: 10 },
              {
                streamType: 2,
                id: 2,
                codec: "aac",
                displayTitle: "English AAC",
                language: "English",
                bitrate: 128,
                default: true,
                selected: true,
              },
              {
                streamType: 2,
                id: 3,
                codec: "aac",
                displayTitle: "English AAC",
                language: "English",
                bitrate: 640,
              },
              {
                streamType: 3,
                id: 4,
                index: 3,
                codec: "srt",
                language: "Polish",
                forced: true,
                hearingImpaired: true,
              },
            ],
          },
          {
            id: 21,
            file: "/Films/movie-b.mkv",
            Stream: [
              {
                streamType: 2,
                id: 5,
                codec: "ac3",
                language: "Polish",
                bitrate: 384,
              },
            ],
          },
        ],
      },
      {
        id: 11,
        Part: [
          {
            id: 22,
            file: "/Films/other-version.mp4",
            Stream: [
              {
                streamType: 2,
                id: 6,
                codec: "aac",
                language: "French",
                bitrate: 96,
              },
            ],
          },
        ],
      },
    ],
  };
  await act(async () =>
    root.render(
      <MediaFiles
        data={data}
        renderActions={(version) => <button>Download {version.label}</button>}
      />,
    ),
  );
  const first = element.querySelector('section[aria-label="Version 1"]')!;
  const part = first.querySelector('section[aria-label="Part 1"]')!;
  const tracks = part.querySelectorAll('ul[aria-label="Audio tracks"] > li');
  expect(tracks).toHaveLength(2);
  expect(facts(tracks[0]).Bitrate).toBe("128 kb/s");
  expect(tracks[0].textContent).toContain("Default");
  expect(tracks[0].textContent).toContain("Selected in Plex");
  expect(facts(tracks[1]).Bitrate).toBe("640 kb/s");
  expect(tracks[1].textContent).not.toContain("Default");
  expect(
    part.querySelectorAll('ul[aria-label="Video tracks"] > li'),
  ).toHaveLength(1);
  const subtitles = part.querySelector(
    'ul[aria-label="Subtitle tracks"] > li',
  )!;
  expect(subtitles.textContent).toContain("Forced");
  expect(subtitles.textContent).toContain("SDH");
  expect(facts(subtitles).Source).toBe("Embedded");
  expect(
    facts(first.querySelector('section[aria-label="Part 2"]')!).Language,
  ).toBe("Polish");
  const second = element.querySelector('section[aria-label="Version 2"]')!;
  expect(facts(second).Language).toBe("French");
  expect(second.textContent).not.toContain("movie-a.mkv");
  expect(
    [...element.querySelectorAll("button")]
      .map((button) => button.textContent)
      .filter((text) => text?.startsWith("Download")),
  ).toEqual(["Download Version 1", "Download Version 2"]);
});

it("reports missing track details without inventing streams or subtitles", async () => {
  await act(async () =>
    root.render(
      <MediaFiles
        data={{
          ratingKey: "2",
          title: "Track",
          type: "track",
          Media: [
            { audioCodec: "flac", Part: [{ file: "/Music/track.flac" }] },
          ],
        }}
      />,
    ),
  );
  expect(element.textContent).toContain(
    "Plex did not provide track details for this file.",
  );
  expect(element.querySelectorAll("li")).toHaveLength(0);
  expect(facts(element)["Audio format"]).toBe("FLAC");
  expect(element.textContent).not.toContain("None");
});

it("does not warn about missing audio/video tracks for ordinary photos", async () => {
  await act(async () =>
    root.render(
      <MediaFiles
        data={{
          ratingKey: "3",
          title: "Photo",
          type: "photo",
          Media: [
            {
              width: 4000,
              height: 3000,
              Part: [{ file: "/Photos/photo.jpg" }],
            },
          ],
        }}
      />,
    ),
  );
  expect(facts(element).Resolution).toBe("4000 × 3000");
  expect(element.textContent).not.toContain("track details");
});
