import type { CapturedPlexSession } from "features/session/model";
import { PlexClient, PlexRequestError } from "shared/api/PlexClient";
import { readPlexMetadataPage } from "shared/api/plexPagination";
import {
  plexArray,
  plexContainer,
  plexInteger,
  plexObject,
  plexString,
  PlexResponseError,
} from "shared/api/plexResponse";
import {
  historyMatches,
  type HistoryCursor,
  type PlaybackAccount,
  type PlaybackHistoryItem,
  type PlaybackHistoryPage,
  type PlaybackStatistic,
  type ReportFilters,
  type ReportRange,
} from "../model/playbackReports";

const resource = "playback reports";
const integer = (value: unknown) => plexInteger(value, resource);
const object = (value: unknown) => plexObject(value, resource);
function identity(value: unknown): string {
  if (typeof value === "number") return String(integer(value));
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  throw new PlexResponseError(resource);
}
function optionalId(value: unknown) {
  return value === undefined ? undefined : identity(value);
}
function text(value: unknown) {
  return value === undefined ? undefined : plexString(value, resource);
}
function records(value: unknown, field: string) {
  const container = plexContainer(value, resource);
  if (container[field] === undefined && container.size !== 0)
    throw new PlexResponseError(resource);
  const rows = plexArray(container[field], resource).map(object);
  if (
    (container.totalSize !== undefined &&
      integer(container.totalSize) !== rows.length) ||
    (container.offset !== undefined && integer(container.offset) !== 0)
  )
    throw new PlexResponseError(resource);
  return rows;
}
export function readPlaybackAccounts(value: unknown): PlaybackAccount[] {
  const seen = new Set<string>();
  return records(value, "Account").map((row) => {
    const id = identity(row.id);
    const name = plexString(row.name, resource);
    if (!name.trim() || seen.has(id)) throw new PlexResponseError(resource);
    seen.add(id);
    return { id, name };
  });
}
export function readPlaybackStatistics(
  value: unknown,
  range: ReportRange,
): PlaybackStatistic[] {
  const seen = new Set<string>();
  const rows = records(value, "StatisticsMedia").map((row) => {
    const result = {
      accountId: identity(row.accountID),
      deviceId: identity(row.deviceID),
      at: integer(row.at),
      timespan: integer(row.timespan),
      type: integer(row.metadataType),
      plays: integer(row.count),
      seconds: integer(row.duration),
    };
    const key = JSON.stringify([
      result.accountId,
      result.deviceId,
      result.at,
      result.timespan,
      result.type,
    ]);
    if (seen.has(key)) throw new PlexResponseError(resource);
    seen.add(key);
    return result;
  });
  if (rows.length && !rows.some((row) => row.timespan === range.timespan))
    throw new PlexResponseError(resource, ["timespan"]);
  return rows.filter(
    (row) =>
      row.timespan === range.timespan &&
      row.at >= range.from &&
      row.at < range.until,
  );
}
function readHistoryItem(value: unknown): PlaybackHistoryItem {
  const row = object(value);
  const id = plexString(row.historyKey, resource);
  if (!/^\/status\/sessions\/history\/\d+$/.test(id))
    throw new PlexResponseError(resource);
  const title = plexString(row.title, resource);
  return {
    id,
    accountId: identity(row.accountID),
    viewedAt: integer(row.viewedAt),
    title: text(row.grandparentTitle) || title,
    subtitle: row.grandparentTitle
      ? [text(row.parentTitle), title].filter(Boolean).join(" · ")
      : undefined,
    ratingKey: optionalId(row.ratingKey),
    type: text(row.type),
    parentRatingKey: optionalId(row.parentRatingKey),
    grandparentRatingKey: optionalId(row.grandparentRatingKey),
    librarySectionID:
      row.librarySectionID === undefined
        ? undefined
        : integer(Number(identity(row.librarySectionID))),
  };
}
export class PlaybackHistoryChangedError extends Error {
  constructor() {
    super(
      "Plex history changed while it was loading. Retry to reload the results.",
    );
  }
}
export function playbackReportError(error: unknown) {
  if (error instanceof PlexRequestError) {
    if (error.status === 401 || error.status === 403)
      return "Plex denied access to this report. Check the active server account and the server's available Dashboard features.";
    if (error.status === 404)
      return "This Plex server does not provide this report.";
    return `Plex could not load this report (HTTP ${error.status}).`;
  }
  return error instanceof Error
    ? error.message
    : "Plex could not load this report.";
}
const HISTORY_PAGE_SIZE = 100;
export function createPlaybackReportsApi(session: CapturedPlexSession) {
  const client = new PlexClient(() => session.token);
  async function read(path: string, signal: AbortSignal) {
    session.assertCurrent(signal);
    const value = await client.get(path, signal);
    session.assertCurrent(signal);
    return value;
  }
  return {
    // History/statistics use PMS account IDs, not Plex.tv/Home user IDs.
    accounts: async (signal: AbortSignal) =>
      readPlaybackAccounts(await read("/accounts", signal)),
    statistics: async (range: ReportRange, signal: AbortSignal) => {
      const params = new URLSearchParams({
        timespan: String(range.timespan),
        // Plex's >/< parameter names represent inclusive comparisons.
        "at>": String(range.from),
        "at<": String(range.until - 1),
      });
      return readPlaybackStatistics(
        await read(`/statistics/media?${params}`, signal),
        range,
      );
    },
    async history(
      filters: ReportFilters,
      range: ReportRange,
      cursor: HistoryCursor | null,
      signal: AbortSignal,
    ): Promise<PlaybackHistoryPage> {
      const offset = cursor?.offset ?? 0;
      // Fix the snapshot's upper bound while paging so new plays do not shift its offsets.
      const until =
        cursor?.until ??
        Math.min(range.until, Math.floor(Date.now() / 1000) + 1);
      const params = new URLSearchParams({
        sort: "viewedAt:desc",
        "viewedAt>": String(range.from),
        "viewedAt<": String(until - 1),
        "X-Plex-Container-Start": String(offset),
        "X-Plex-Container-Size": String(HISTORY_PAGE_SIZE),
      });
      if (filters.account) params.set("accountID", filters.account);
      if (filters.library) params.set("librarySectionID", filters.library);
      const page = readPlexMetadataPage(
        await read(`/status/sessions/history/all?${params}`, signal),
        resource,
        offset,
        HISTORY_PAGE_SIZE,
      );
      if (cursor?.total !== undefined && page.total !== cursor.total)
        throw new PlaybackHistoryChangedError();
      const rows = page.rows.map(readHistoryItem);
      if (cursor?.lastId && rows.some((row) => row.id === cursor.lastId))
        throw new PlaybackHistoryChangedError();
      if (new Set(rows.map((row) => row.id)).size !== rows.length)
        throw new PlexResponseError(resource);
      if (
        rows.some(
          (row) =>
            row.viewedAt < range.from ||
            row.viewedAt >= until ||
            (filters.account && row.accountId !== filters.account) ||
            (filters.library &&
              String(row.librarySectionID) !== filters.library),
        )
      )
        throw new PlexResponseError(resource);
      const nextOffset = offset + rows.length;
      return {
        items: rows.filter((row) => historyMatches(row, filters.query)),
        checked: nextOffset,
        next: (
          page.total !== undefined
            ? nextOffset < page.total
            : rows.length === HISTORY_PAGE_SIZE
        )
          ? {
              offset: nextOffset,
              until,
              total: page.total,
              lastId: rows.at(-1)?.id,
            }
          : null,
      };
    },
  };
}
