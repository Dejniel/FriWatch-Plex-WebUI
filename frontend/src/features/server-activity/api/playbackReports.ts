import type { CapturedPlexSession } from "features/session/model";
import { createPlaybackSnapshotApi } from "./playbackSnapshot";
import { getMediaMetadataBatch } from "entities/media/model";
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
  estimateHistoryStatistics,
  type HistoryCursor,
  type PlaybackAccount,
  type PlaybackHistoryItem,
  type PlaybackHistoryPage,
  type PlaybackStatistic,
  type PlaybackStatisticsReport,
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
  return readAccountRecords(records(value, "Account"));
}
function readAccountRecords(rows: unknown[]): PlaybackAccount[] {
  const seen = new Set<string>();
  return rows.map((value) => {
    const row = object(value);
    const id = identity(row.id);
    const name = text(row.name)?.trim() || undefined;
    if (seen.has(id)) throw new PlexResponseError(resource);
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
    duration: row.duration === undefined ? undefined : integer(row.duration),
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
  const saved = createPlaybackSnapshotApi(session);
  async function read(path: string, signal: AbortSignal) {
    session.assertCurrent(signal);
    const value = await client.get(path, signal);
    session.assertCurrent(signal);
    return value;
  }
  async function history(
    filters: Pick<ReportFilters, "account" | "library" | "query">,
    range: ReportRange,
    cursor: HistoryCursor | null,
    signal: AbortSignal,
  ): Promise<PlaybackHistoryPage> {
    const offset = cursor?.offset ?? 0;
    // Fix the snapshot's upper bound while paging so new plays do not shift its offsets.
    const until =
      cursor?.until ?? Math.min(range.until, Math.floor(Date.now() / 1000) + 1);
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
          (filters.library && String(row.librarySectionID) !== filters.library),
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
  }

  async function historyStatistics(
    range: ReportRange,
    signal: AbortSignal,
    after?: { id: number; at: number },
  ) {
    const historyRange = {
      ...range,
      from: Math.max(range.from, after?.at ?? 0),
    };
    if (historyRange.from >= range.until) return [];
    const items: PlaybackHistoryItem[] = [];
    const seen = new Set<string>();
    let cursor: HistoryCursor | null = null;
    do {
      const page = await history(
        { account: "", library: "", query: "" },
        historyRange,
        cursor,
        signal,
      );
      for (const item of page.items) {
        if (seen.has(item.id)) throw new PlaybackHistoryChangedError();
        seen.add(item.id);
        if (after && Number(item.id.split("/").at(-1)) <= after.id) continue;
        items.push(item);
      }
      cursor = page.next;
    } while (cursor);

    const ids = [
      ...new Set(
        items.flatMap((item) =>
          !item.duration && item.ratingKey ? [item.ratingKey] : [],
        ),
      ),
    ];
    const durations = new Map<string, number>();
    for (let offset = 0; offset < ids.length; offset += 50) {
      session.assertCurrent(signal);
      try {
        const metadata = await getMediaMetadataBatch(
          ids.slice(offset, offset + 50),
          signal,
          client,
        );
        session.assertCurrent(signal);
        for (const item of metadata) {
          if (item.duration !== undefined)
            durations.set(item.ratingKey, item.duration);
        }
      } catch (error) {
        session.assertCurrent(signal);
        // PMS omits deleted titles from mixed batches and returns 404 if all are gone.
        if (!(error instanceof PlexRequestError && error.status === 404))
          throw error;
      }
    }
    session.assertCurrent(signal);
    return estimateHistoryStatistics(items, durations, range);
  }

  return {
    // History/statistics use PMS account IDs, not Plex.tv/Home user IDs.
    accounts: async (signal: AbortSignal) =>
      readPlaybackAccounts(await read("/accounts", signal)),
    async statistics(
      range: ReportRange,
      signal: AbortSignal,
    ): Promise<PlaybackStatisticsReport> {
      const params = new URLSearchParams({
        timespan: String(range.timespan),
        // Plex's >/< parameter names represent inclusive comparisons.
        "at>": String(range.from),
        "at<": String(range.until - 1),
      });
      try {
        const value = await read(`/statistics/media?${params}`, signal);
        const rows = readPlaybackStatistics(value, range);
        const container = plexContainer(value, resource);
        const accounts =
          container.Account === undefined
            ? []
            : readAccountRecords(plexArray(container.Account, resource));
        return { source: "plex", rows, accounts };
      } catch (error) {
        session.assertCurrent(signal);
        if (
          !(
            error instanceof PlexRequestError &&
            [403, 404].includes(error.status)
          )
        )
          throw error;
      }
      const { snapshot, rows } = await saved.statistics(range, signal);
      if (snapshot) {
        let newerHistory: PlaybackStatisticsReport["newerHistory"];
        try {
          newerHistory = {
            rows: await historyStatistics(range, signal, {
              id: snapshot.historyId,
              at: snapshot.historyAt,
            }),
          };
        } catch (error) {
          session.assertCurrent(signal);
          newerHistory = { rows: [], error: playbackReportError(error) };
        }
        return {
          source: "snapshot",
          rows,
          accounts: snapshot.accounts,
          snapshot,
          newerHistory,
        };
      }
      return {
        source: "history",
        rows: await historyStatistics(range, signal),
      };
    },
    history,
  };
}
