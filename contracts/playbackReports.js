export class PlaybackReportDataError extends Error {
  constructor() {
    super("Plex returned invalid playback report data.");
    this.name = "PlaybackReportDataError";
  }
}
function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new PlaybackReportDataError();
  return value;
}
function integer(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new PlaybackReportDataError();
  return value;
}
function text(value) {
  if (typeof value !== "string") throw new PlaybackReportDataError();
  return value;
}
function identity(value) {
  if (typeof value === "number") return String(integer(value));
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new PlaybackReportDataError();
  return value;
}
function unique(value, decode, key) {
  if (!Array.isArray(value)) throw new PlaybackReportDataError();
  const seen = new Set();
  return value.map((entry) => {
    const row = decode(entry),
      id = key(row);
    if (seen.has(id)) throw new PlaybackReportDataError();
    seen.add(id);
    return row;
  });
}
export function decodePlaybackAccounts(value) {
  return unique(
    value,
    (entry) => {
      const row = object(entry),
        id = identity(row.id);
      const name = row.name === undefined ? undefined : text(row.name).trim();
      return { id, ...(name ? { name } : {}) };
    },
    (row) => row.id,
  );
}
export function decodePlaybackStatistic(value) {
  const row = object(value),
    timespan = integer(row.timespan);
  if (timespan > 4) throw new PlaybackReportDataError();
  return {
    accountId: identity(row.accountId),
    deviceId: identity(row.deviceId),
    at: integer(row.at),
    timespan,
    type: integer(row.type),
    plays: integer(row.plays),
    seconds: integer(row.seconds),
  };
}
export function decodePlaybackStatistics(value) {
  return unique(value, decodePlaybackStatistic, (row) =>
    JSON.stringify([
      row.accountId,
      row.deviceId,
      row.at,
      row.timespan,
      row.type,
    ]),
  );
}
export function decodePlaybackSnapshot(value, serverId) {
  if (value === null) return null;
  const row = object(value);
  if (text(row.serverId) !== serverId) throw new PlaybackReportDataError();
  return {
    serverId,
    importedAt: integer(row.importedAt),
    historyId: integer(row.historyId),
    historyAt: integer(row.historyAt),
    rowCount: integer(row.rowCount),
    accounts: decodePlaybackAccounts(row.accounts),
  };
}
export function decodePlaybackStatisticsStatus(value, serverId) {
  const row = object(value),
    job = object(row.import);
  if (!["idle", "running", "failed"].includes(job.state))
    throw new PlaybackReportDataError();
  const state =
    job.state === "failed"
      ? { state: "failed", error: text(job.error) }
      : { state: job.state };
  return {
    snapshot: decodePlaybackSnapshot(row.snapshot, serverId),
    import: state,
  };
}
export function decodeSavedPlaybackStatistics(value, range, serverId) {
  const row = object(value),
    snapshot = decodePlaybackSnapshot(row.snapshot, serverId);
  const rows = decodePlaybackStatistics(row.rows);
  if (
    (!snapshot && rows.length) ||
    (snapshot && rows.length > snapshot.rowCount) ||
    rows.some(
      (row) =>
        row.timespan !== range.timespan ||
        row.at < range.from ||
        row.at >= range.until,
    )
  )
    throw new PlaybackReportDataError();
  return { snapshot, rows };
}
