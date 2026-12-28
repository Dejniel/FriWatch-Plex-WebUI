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
  import: { state: "idle" | "running" | "failed"; error?: string };
}
export interface SavedPlaybackStatistics {
  snapshot: PlaybackStatisticsSnapshot | null;
  rows: PlaybackStatistic[];
}
