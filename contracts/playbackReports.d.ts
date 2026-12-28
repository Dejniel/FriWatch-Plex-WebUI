export interface PlaybackAccount {
  id: string;
  name?: string;
}
export interface PlaybackReportRange {
  from: number;
  until: number;
  timespan: 0 | 1 | 3;
}
export interface PlaybackStatistic {
  accountId: string;
  deviceId: string;
  at: number;
  timespan: number;
  type: number;
  plays: number;
  seconds: number;
}
export interface PlaybackStatisticsSnapshot {
  serverId: string;
  importedAt: number;
  historyId: number;
  historyAt: number;
  rowCount: number;
  accounts: PlaybackAccount[];
}
export interface PlaybackStatisticsStatus {
  snapshot: PlaybackStatisticsSnapshot | null;
  import: { state: "idle" | "running" } | { state: "failed"; error: string };
}
export class PlaybackReportDataError extends Error {
  constructor();
}
export function decodePlaybackAccounts(value: unknown): PlaybackAccount[];
export function decodePlaybackStatistic(value: unknown): PlaybackStatistic;
export function decodePlaybackStatistics(value: unknown): PlaybackStatistic[];
export function decodePlaybackSnapshot(
  value: unknown,
  serverId: string,
): PlaybackStatisticsSnapshot | null;
export function decodePlaybackStatisticsStatus(
  value: unknown,
  serverId: string,
): PlaybackStatisticsStatus;
export function decodeSavedPlaybackStatistics(
  value: unknown,
  range: PlaybackReportRange,
  serverId: string,
): SavedPlaybackStatistics;
export interface SavedPlaybackStatistics {
  snapshot: PlaybackStatisticsSnapshot | null;
  rows: PlaybackStatistic[];
}
