import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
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
  mergePlaybackAccounts,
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
  const api = createPlaybackReportsApi(session);
  return {
    key,
    api,
    saved: api.snapshot,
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
      refetchInterval: 60_000,
    },
    serverQueryClient,
  );
}
export function usePlaybackSnapshot(enabled = true, knownImportedAt = 0) {
  const { key, saved, ready, session } = useReportSession();
  const queryKey = [...key, "snapshot"];
  const query = useQuery(
    {
      queryKey,
      queryFn: ({ signal }) => saved.status(signal),
      enabled: ready && enabled,
      subscribed: enabled,
      staleTime: 60_000,
      refetchInterval: (query) =>
        query.state.data?.import.state === "running" ? 2000 : false,
    },
    serverQueryClient,
  );
  const previous = useRef<{ key: typeof key; importedAt: number } | null>(null);
  const mutation = useMutation(
    {
      mutationFn: () => saved.startImport(),
      gcTime: 0,
      onMutate: async () => {
        session.assertCurrent();
        const baseline = Math.max(
          query.data?.snapshot?.importedAt ?? 0,
          knownImportedAt,
        );
        await serverQueryClient.cancelQueries({ queryKey, exact: true });
        session.assertCurrent();
        return baseline;
      },
      onSuccess: async (value) => {
        if (!session.isCurrent()) return;
        await serverQueryClient.cancelQueries({ queryKey, exact: true });
        if (session.isCurrent())
          serverQueryClient.setQueryData(queryKey, value);
      },
      onError: async () => {
        if (!session.isCurrent()) return;
        await serverQueryClient.cancelQueries({ queryKey, exact: true });
        if (session.isCurrent())
          await serverQueryClient.invalidateQueries({ queryKey, exact: true });
      },
    },
    serverQueryClient,
  );
  const {
    isError: startFailed,
    context: baseline,
    reset: resetStart,
  } = mutation;
  useEffect(() => {
    if (!query.data) return;
    const importedAt = query.data.snapshot?.importedAt ?? 0;
    const previousImportedAt =
      previous.current?.key === key ? previous.current.importedAt : baseline;
    if (previousImportedAt !== undefined && previousImportedAt !== importedAt) {
      for (const resource of ["statistics", "accounts"])
        void serverQueryClient.invalidateQueries({
          queryKey: [...key, resource],
        });
    }
    if (
      startFailed &&
      baseline !== undefined &&
      (query.data.import.state === "running" || importedAt !== baseline)
    )
      resetStart();
    previous.current = { key, importedAt };
  }, [key, query.data, startFailed, baseline, resetStart]);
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
      queryFn: ({ signal }) => api.statisticsSource(range, signal),
      enabled: ready && enabled,
      subscribed: enabled,
      staleTime: (query) =>
        query.state.data?.source === "plex" ? 30_000 : 300_000,
      refetchInterval: (query) =>
        query.state.data?.source === "plex" ? 60_000 : 300_000,
    },
    serverQueryClient,
  );
  const report = query.data;
  const measured = report && report.source !== "history" ? report : undefined;
  const snapshot =
    measured?.source === "snapshot" ? measured.snapshot : undefined;
  const after = snapshot
    ? { id: snapshot.historyId, at: snapshot.historyAt }
    : null;
  const usesHistory = report?.source === "history" || Boolean(snapshot);
  const estimates = useQuery(
    {
      queryKey: [...key, "estimates", range, after],
      queryFn: ({ signal }) =>
        api.historyStatistics(range, signal, after ?? undefined),
      enabled: ready && enabled && usesHistory,
      subscribed: enabled && usesHistory,
      staleTime: 300_000,
      refetchInterval: 300_000,
    },
    serverQueryClient,
  );
  const estimatedSummary = useMemo(
    () => summarizePlayback(estimates.data ?? [], account),
    [estimates.data, account],
  );
  const measuredSummary = useMemo(
    () => summarizePlayback(measured?.rows ?? [], account),
    [measured?.rows, account],
  );
  const estimated = report?.source === "history";
  return {
    query,
    estimates,
    estimated,
    source: report?.source,
    snapshot,
    accounts: measured?.accounts ?? [],
    accountIds: [
      ...(measured?.rows ?? []),
      ...(usesHistory ? (estimates.data ?? []) : []),
    ].map((row) => row.accountId),
    hasData: Boolean(measured || (estimated && estimates.data)),
    summary: estimated ? estimatedSummary : measuredSummary,
    newerSummary: snapshot ? estimatedSummary : undefined,
  };
}

export function usePlaybackReportModel(
  tab: "statistics" | "history",
  filters: ReportFilters,
) {
  const range = useReportRange(filters.period);
  const directory = usePlaybackAccounts();
  const statistics = usePlaybackStatistics(
    range,
    filters.account,
    tab === "statistics",
  );
  const saved = usePlaybackSnapshot(
    tab === "history" ||
      statistics.source === "history" ||
      statistics.source === "snapshot",
    statistics.snapshot?.importedAt,
  );
  const history = usePlaybackHistory(filters, range, tab === "history");
  const accounts = mergePlaybackAccounts(
    [
      saved.query.data?.snapshot?.accounts ?? [],
      statistics.accounts,
      directory.data ?? [],
    ],
    [
      filters.account,
      ...statistics.accountIds,
      ...history.items.map((row) => row.accountId),
    ],
  );
  return { range, directory, saved, statistics, history, accounts };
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
      subscribed: enabled,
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
