import axios from "axios";
import type {
  PlaybackStatisticsSnapshot,
  PlaybackStatisticsStatus,
  SavedPlaybackStatistics,
} from "@friwatch/contracts";
import type { CapturedPlexSession } from "features/session/model";
import { getBackendURL } from "shared/api/backend";
import {
  plexInteger,
  plexObject,
  plexString,
  PlexResponseError,
} from "shared/api/plexResponse";
import type { PlaybackAccount, ReportRange } from "../model/playbackReports";

const resource = "saved playback statistics";
const object = (value: unknown) => plexObject(value, resource);
const integer = (value: unknown) => plexInteger(value, resource);
const string = (value: unknown) => plexString(value, resource);
function readSnapshot(value: unknown): PlaybackStatisticsSnapshot | null {
  if (value === null) return null;
  const row = object(value);
  if (!Array.isArray(row.accounts)) throw new PlexResponseError(resource);
  const accounts = row.accounts.map((value: unknown): PlaybackAccount => {
    const account = object(value);
    const id = string(account.id);
    if (!/^\d+$/.test(id)) throw new PlexResponseError(resource);
    return {
      id,
      ...(account.name === undefined ? {} : { name: string(account.name) }),
    };
  });
  if (new Set(accounts.map((account) => account.id)).size !== accounts.length)
    throw new PlexResponseError(resource);
  return {
    serverId: string(row.serverId),
    importedAt: integer(row.importedAt),
    historyId: integer(row.historyId),
    historyAt: integer(row.historyAt),
    rowCount: integer(row.rowCount),
    accounts,
  };
}
function readStatus(value: unknown): PlaybackStatisticsStatus {
  const row = object(value),
    job = object(row.import);
  if (!["idle", "running", "failed"].includes(String(job.state)))
    throw new PlexResponseError(resource);
  return {
    snapshot: readSnapshot(row.snapshot),
    import: {
      state: job.state as PlaybackStatisticsStatus["import"]["state"],
      ...(job.error === undefined ? {} : { error: string(job.error) }),
    },
  };
}
export function createPlaybackSnapshotApi(session: CapturedPlexSession) {
  async function request(
    path: string,
    method: "GET" | "POST",
    signal?: AbortSignal,
  ): Promise<unknown> {
    session.assertCurrent(signal);
    const response = await axios.request({
      url: `${getBackendURL()}/playback-statistics/${encodeURIComponent(session.scope?.serverId ?? "")}${path}`,
      method,
      signal,
      timeout: 30_000,
      headers: { "X-Plex-Token": session.token },
      validateStatus: () => true,
    });
    session.assertCurrent(signal);
    if (response.status !== 200 && response.status !== 202)
      throw new Error(
        typeof response.data?.error === "string"
          ? response.data.error
          : "Saved playback statistics could not be loaded.",
      );
    return response.data;
  }
  function checkSnapshot(snapshot: PlaybackStatisticsSnapshot | null) {
    if (snapshot && snapshot.serverId !== session.scope?.serverId)
      throw new PlexResponseError(resource);
    return snapshot;
  }
  return {
    async status(signal: AbortSignal) {
      const status = readStatus(await request("", "GET", signal));
      checkSnapshot(status.snapshot);
      return status;
    },
    async startImport() {
      const status = readStatus(await request("/import", "POST"));
      checkSnapshot(status.snapshot);
      return status;
    },
    async statistics(
      range: ReportRange,
      signal: AbortSignal,
    ): Promise<SavedPlaybackStatistics> {
      const params = new URLSearchParams(
        Object.entries(range).map(([key, value]) => [key, String(value)]),
      );
      const result = object(await request(`/rows?${params}`, "GET", signal));
      const snapshot = checkSnapshot(readSnapshot(result.snapshot));
      if (!Array.isArray(result.rows)) throw new PlexResponseError(resource);
      const seen = new Set<string>();
      const rows = result.rows.map((value: unknown) => {
        const row = object(value);
        const accountId = string(row.accountId),
          deviceId = string(row.deviceId);
        if (!/^\d+$/.test(accountId) || !/^\d+$/.test(deviceId))
          throw new PlexResponseError(resource);
        const at = integer(row.at),
          timespan = integer(row.timespan);
        if (at < range.from || at >= range.until || timespan !== range.timespan)
          throw new PlexResponseError(resource);
        const type = integer(row.type);
        const key = JSON.stringify([accountId, deviceId, at, timespan, type]);
        if (seen.has(key)) throw new PlexResponseError(resource);
        seen.add(key);
        return {
          accountId,
          deviceId,
          at,
          timespan,
          type,
          plays: integer(row.plays),
          seconds: integer(row.seconds),
        };
      });
      if (!snapshot && rows.length) throw new PlexResponseError(resource);
      if (snapshot && rows.length > snapshot.rowCount)
        throw new PlexResponseError(resource);
      return { snapshot, rows };
    },
  };
}
