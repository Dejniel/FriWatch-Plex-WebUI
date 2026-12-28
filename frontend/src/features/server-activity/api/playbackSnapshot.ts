import axios from "axios";
import {
  decodePlaybackStatisticsStatus,
  decodeSavedPlaybackStatistics,
  type SavedPlaybackStatistics,
  type PlaybackReportRange as ReportRange,
} from "@friwatch/contracts";
import type { CapturedPlexSession } from "features/session/model";
import { getBackendURL } from "shared/api/backend";
export function createPlaybackSnapshotApi(session: CapturedPlexSession) {
  const serverId = session.scope?.serverId ?? "";
  async function request(
    path: string,
    method: "GET" | "POST",
    signal?: AbortSignal,
  ): Promise<unknown> {
    session.assertCurrent(signal);
    const response = await axios.request({
      url: `${getBackendURL()}/playback-statistics/${encodeURIComponent(serverId)}${path}`,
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
  return {
    async status(signal: AbortSignal) {
      return decodePlaybackStatisticsStatus(
        await request("", "GET", signal),
        serverId,
      );
    },
    async startImport() {
      return decodePlaybackStatisticsStatus(
        await request("/import", "POST"),
        serverId,
      );
    },
    async statistics(
      range: ReportRange,
      signal: AbortSignal,
    ): Promise<SavedPlaybackStatistics> {
      const params = new URLSearchParams(
        Object.entries(range).map(([key, value]) => [key, String(value)]),
      );
      return decodeSavedPlaybackStatistics(
        await request(`/rows?${params}`, "GET", signal),
        range,
        serverId,
      );
    },
  };
}
