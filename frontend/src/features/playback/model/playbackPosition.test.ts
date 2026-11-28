import type { MediaVersion } from "entities/media/model";
import { resumePositionForVersion } from "./playbackPosition";

function version(
  id: number,
  partDuration?: number,
  mediaDuration?: number,
): MediaVersion {
  const part = { id, key: `/library/parts/${id}/file`, duration: partDuration };
  return {
    mediaIndex: id,
    partIndex: 0,
    part,
    media: { duration: mediaDuration, Part: [part] },
  };
}
const original = version(1, 120_000);
const atHalf = { seconds: 60, durationSeconds: 120, version: original };

it("preserves relative progress when switching to shorter and longer files", () => {
  expect(resumePositionForVersion(atHalf, version(2, 60_000))).toBe(30);
  expect(resumePositionForVersion(atHalf, version(2, 180_000))).toBe(90);
});
it("uses the player's duration and the destination part rather than the title or rendition duration", () => {
  expect(
    resumePositionForVersion(
      { ...atHalf, durationSeconds: 100 },
      version(2, 40_000, 60_000),
    ),
  ).toBe(24);
});
it("retains exact time for the same file even if indexes or reported durations differ", () => {
  expect(
    resumePositionForVersion(atHalf, { ...version(1, 60_000), mediaIndex: 5 }),
  ).toBe(60);
});
it("falls back to source part duration and then rendition duration when playback duration is unavailable", () => {
  expect(
    resumePositionForVersion(
      { ...atHalf, durationSeconds: 0 },
      version(2, 60_000),
    ),
  ).toBe(30);
  expect(
    resumePositionForVersion(
      {
        ...atHalf,
        version: version(1, undefined, 120_000),
        durationSeconds: NaN,
      },
      version(2, undefined, 60_000),
    ),
  ).toBe(30);
});
it("keeps exact time when either duration is unknown, bounded by the destination if known", () => {
  expect(
    resumePositionForVersion(
      { ...atHalf, durationSeconds: 0, version: version(1) },
      version(2, 90_000),
    ),
  ).toBe(60);
  expect(resumePositionForVersion(atHalf, version(2))).toBe(60);
  const position = resumePositionForVersion(
    { seconds: 90, durationSeconds: 0 },
    version(2, 30_000),
  );
  expect(position).toBeGreaterThan(29);
  expect(position).toBeLessThan(30);
});
it("normalizes invalid positions and avoids seeking exactly to the end of another file", () => {
  for (const seconds of [-1, NaN, Infinity])
    expect(
      resumePositionForVersion({ ...atHalf, seconds }, version(2, 60_000)),
    ).toBe(0);
  expect(
    resumePositionForVersion({ ...atHalf, seconds: 120 }, version(2, 60_000)),
  ).toBeLessThan(60);
});
