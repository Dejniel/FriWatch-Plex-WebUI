import type { MediaVersion } from "entities/media/model";

export interface PlaybackPosition {
  seconds: number;
  durationSeconds: number;
  version?: MediaVersion;
}

function validDuration(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function versionDuration(version: MediaVersion | undefined) {
  const milliseconds =
    validDuration(version?.part.duration) ??
    validDuration(version?.media.duration);
  return milliseconds === undefined ? undefined : milliseconds / 1000;
}

/** Track/quality restarts keep time; a different file keeps relative progress. */
export function resumePositionForVersion(
  position: PlaybackPosition,
  target: MediaVersion,
) {
  const seconds = Number.isFinite(position.seconds)
    ? Math.max(0, position.seconds)
    : 0;
  if (
    position.version?.part.id === target.part.id &&
    position.version?.part.key === target.part.key
  )
    return seconds;
  const fromDuration =
    validDuration(position.durationSeconds) ??
    versionDuration(position.version);
  const toDuration = versionDuration(target);
  const mapped =
    fromDuration && toDuration
      ? (seconds / fromDuration) * toDuration
      : seconds;
  // Stay within the new file without triggering Ended while switching versions.
  return toDuration
    ? Math.min(mapped, Math.max(0, toDuration - 0.001))
    : mapped;
}
