import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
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
  const key = [
    ...activityKeys(activityContext({ scope, revision })).all,
    "reports",
  ];
  return {
    key,
    api: createPlaybackReportsApi(session),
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
    },
    serverQueryClient,
  );
}
export function usePlaybackStatistics(range: ReportRange, account: string) {
  const { key, api, ready } = useReportSession();
  const query = useQuery(
    {
      queryKey: [...key, "statistics", range],
      queryFn: ({ signal }) => api.statistics(range, signal),
      enabled: ready,
      staleTime: (query) =>
        query.state.data?.source === "history" ? 300_000 : 30_000,
      refetchInterval: (query) =>
        query.state.data?.source === "history" ? 300_000 : 60_000,
    },
    serverQueryClient,
  );
  const summary = useMemo(
    () => summarizePlayback(query.data?.rows ?? [], account),
    [query.data, account],
  );
  return { query, summary };
}
export function usePlaybackHistory(filters: ReportFilters, range: ReportRange) {
  const { key, api, ready } = useReportSession();
  const queryKey = [...key, "history", filters, range];
  const query = useInfiniteQuery(
    {
      queryKey,
      queryFn: ({ pageParam, signal }) =>
        api.history(filters, range, pageParam, signal),
      initialPageParam: null as HistoryCursor | null,
      getNextPageParam: (page) => page.next,
      enabled: ready,
    },
    serverQueryClient,
  );
  const [limit, setLimit] = useState(50);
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
    if (items.length < limit && hasNextPage && !isFetching && !isError)
      void fetchNextPage();
  }, [items.length, limit, hasNextPage, isFetching, isError, fetchNextPage]);
  return {
    query,
    items: items.slice(0, limit),
    checked: query.data?.pages.at(-1)?.checked ?? 0,
    more: items.length > limit || Boolean(query.hasNextPage),
    loadMore: () => setLimit((count) => count + 50),
    retry: () =>
      query.error instanceof PlaybackHistoryChangedError
        ? serverQueryClient.resetQueries({ queryKey, exact: true })
        : query.isFetchNextPageError
          ? query.fetchNextPage()
          : query.refetch(),
  };
}
