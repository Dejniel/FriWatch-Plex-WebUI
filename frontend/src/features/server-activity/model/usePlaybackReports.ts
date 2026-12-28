import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { createPlaybackSnapshotApi } from "../api/playbackSnapshot";
import {
  capturePlexSession,
  useActiveServerScope,
  useAuthSession,
} from "features/session/model";
import { serverQueryClient } from "shared/api/queryClient";
import {
  createPlaybackReportsApi,
  PlaybackHistoryChangedError,
} from "../api/playbackReports";
import { activityContext, activityKeys } from "./activityState";
import {
  summarizePlayback,
  reportRange,
  type HistoryCursor,
  type ReportFilters,
  type ReportPeriod,
  type ReportRange,
} from "./playbackReports";

export function useReportRange(period: ReportPeriod) {
  const [today, setToday] = useState(() => new Date());
  const range = reportRange(period, today);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setToday(new Date()),
      Math.max(1, range.until * 1000 - Date.now() + 1),
    );
    return () => window.clearTimeout(timer);
  }, [range.until]);
  return range;
}

function useReportSession() {
  const scope = useActiveServerScope();
  const revision = useAuthSession((state) => state.revision);
  const session = capturePlexSession();
  const context = activityContext({ scope, revision });
  const key = useMemo(
    () => [...activityKeys(context).all, "reports"],
    [context],
  );
  return {
    key,
    api: createPlaybackReportsApi(session),
    saved: createPlaybackSnapshotApi(session),
    session,
    ready: session.isCurrent(),
  };
}
export function usePlaybackAccounts() {
  const { key, api, ready } = useReportSession();
  return useQuery(
    {
      queryKey: [...key, "accounts"],
      queryFn: ({ signal }) => api.accounts(signal),
      enabled: ready,
      staleTime: 60_000,
    },
    serverQueryClient,
  );
}
export function usePlaybackSnapshot() {
  const { key, saved, ready, session } = useReportSession();
  const queryKey = [...key, "snapshot"];
  const query = useQuery(
    {
      queryKey,
      queryFn: ({ signal }) => saved.status(signal),
      enabled: ready,
      staleTime: 60_000,
      refetchInterval: (query) =>
        query.state.data?.import.state === "running" ? 2000 : false,
    },
    serverQueryClient,
  );
  const previous = useRef<{ key: typeof key; importedAt: number } | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const importedAt = query.data.snapshot?.importedAt ?? 0;
    if (
      previous.current?.key === key &&
      previous.current.importedAt !== importedAt
    )
      void serverQueryClient.invalidateQueries({
        queryKey: [...key, "statistics"],
      });
    previous.current = { key, importedAt };
  }, [key, query.data]);
  const mutation = useMutation(
    {
      mutationFn: () => saved.startImport(),
      gcTime: 0,
      onSuccess: (value) => {
        if (session.isCurrent())
          serverQueryClient.setQueryData(queryKey, value);
      },
    },
    serverQueryClient,
  );
  return { query, mutation };
}
export function usePlaybackStatistics(
  range: ReportRange,
  account: string,
  enabled = true,
) {
  const { key, api, ready } = useReportSession();
  const query = useQuery(
    {
      queryKey: [...key, "statistics", range],
      queryFn: ({ signal }) => api.statistics(range, signal),
      enabled: ready && enabled,
      staleTime: (query) =>
        query.state.data?.source === "plex" ? 30_000 : 300_000,
      refetchInterval: (query) =>
        query.state.data?.source === "plex" ? 60_000 : 300_000,
    },
    serverQueryClient,
  );
  const summary = useMemo(
    () => summarizePlayback(query.data?.rows ?? [], account),
    [query.data, account],
  );
  return { query, summary };
}
export function usePlaybackHistory(
  filters: ReportFilters,
  range: ReportRange,
  enabled = true,
) {
  const { key, api, ready } = useReportSession();
  const queryKey = [...key, "history", filters, range];
  const query = useInfiniteQuery(
    {
      queryKey,
      queryFn: ({ pageParam, signal }) =>
        api.history(filters, range, pageParam, signal),
      initialPageParam: null as HistoryCursor | null,
      getNextPageParam: (page) => page.next,
      enabled: ready && enabled,
    },
    serverQueryClient,
  );
  const identity = JSON.stringify([filters, range]);
  const [window, setWindow] = useState({ identity, limit: 50 });
  const limit = window.identity === identity ? window.limit : 50;
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (query.data?.pages ?? [])
      .flatMap((page) => page.items)
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      });
  }, [query.data]);
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  // Title search follows native source pages, including pages with no matches.
  useEffect(() => {
    if (
      enabled &&
      items.length < limit &&
      hasNextPage &&
      !isFetching &&
      !isError
    )
      void fetchNextPage();
  }, [
    enabled,
    items.length,
    limit,
    hasNextPage,
    isFetching,
    isError,
    fetchNextPage,
  ]);
  return {
    query,
    items: items.slice(0, limit),
    checked: query.data?.pages.at(-1)?.checked ?? 0,
    more: items.length > limit || Boolean(query.hasNextPage),
    loadMore: () => setWindow({ identity, limit: limit + 50 }),
    retry: () =>
      query.error instanceof PlaybackHistoryChangedError
        ? serverQueryClient.resetQueries({ queryKey, exact: true })
        : query.isFetchNextPageError
          ? query.fetchNextPage()
          : query.refetch(),
  };
}
