import { Alert, Box, Button, Tab, Tabs, Typography } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { useCanManageServer } from "features/session/model";
import {
  activityTab,
  readReportFilters,
  type ActivityTab,
  type ReportFilters,
  type ReportUpdate,
} from "../model/playbackReports";
import { usePlaybackReportModel } from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";
import { CurrentServerActivity } from "./CurrentServerActivity";
import { PlaybackReportFilters } from "./PlaybackReportFilters";
import { PlaybackStatistics } from "./PlaybackStatistics";
import { PlaybackHistory } from "./PlaybackHistory";
import { PlaybackStatisticsCopy } from "./PlaybackStatisticsCopy";

export function ServerActivityScreen() {
  const [params, setParams] = useSearchParams();
  const canManage = useCanManageServer();
  const tab = activityTab(params);
  const filters = readReportFilters(params);
  const change = (patch: ReportUpdate) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        const param = key === "query" ? "q" : key;
        if (value) next.set(param, value);
        else next.delete(param);
      }
      return next;
    });
  return (
    <Box sx={{ width: "100%", minWidth: 0 }}>
      <Typography variant="h4" component="h1" sx={{ mb: 2 }}>
        Dashboard
      </Typography>
      <Tabs
        value={tab}
        onChange={(_, value: ActivityTab) => change({ tab: value })}
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        aria-label="Server activity views"
        sx={{
          mb: 3,
          "& .MuiTab-root": {
            minWidth: 0,
            px: { xs: 1, sm: 2 },
            fontSize: { xs: "0.8125rem", sm: "0.875rem" },
          },
        }}
      >
        <Tab
          id="activity-tab-statistics"
          aria-controls="activity-panel-statistics"
          value="statistics"
          label="Statistics"
          disabled={!canManage}
        />
        <Tab
          id="activity-tab-history"
          aria-controls="activity-panel-history"
          value="history"
          label="Watch history"
          disabled={!canManage}
        />
        <Tab
          id="activity-tab-now"
          aria-controls="activity-panel-now"
          value="now"
          label="Live activity"
        />
      </Tabs>
      <Box
        role="tabpanel"
        id={`activity-panel-${tab}`}
        aria-labelledby={`activity-tab-${tab}`}
      >
        {tab === "now" ? (
          <CurrentServerActivity />
        ) : canManage ? (
          <PlaybackReports tab={tab} filters={filters} change={change} />
        ) : (
          <Alert severity="info">
            Server administration permission is required to view playback
            history and statistics.
          </Alert>
        )}
      </Box>
    </Box>
  );
}

function PlaybackReports({
  tab,
  filters,
  change,
}: {
  tab: "statistics" | "history";
  filters: ReportFilters;
  change: (patch: ReportUpdate) => void;
}) {
  const { directory, range, saved, statistics, history, accounts } =
    usePlaybackReportModel(tab, filters);
  return (
    <>
      {directory.isError && (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => void directory.refetch()}>Retry</Button>
          }
        >
          {playbackReportError(directory.error)} The user directory could not be
          refreshed.
        </Alert>
      )}
      <PlaybackReportFilters
        filters={filters}
        accounts={accounts}
        history={tab === "history"}
        change={change}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        component="p"
        sx={{ mb: 2 }}
      >
        Calendar periods use local time (
        {Intl.DateTimeFormat().resolvedOptions().timeZone}).
      </Typography>
      {tab === "statistics" ? (
        <>
          {(statistics.source === "history" ||
            statistics.source === "snapshot") && (
            <PlaybackStatisticsCopy
              model={saved}
              importedAt={statistics.snapshot?.importedAt}
            />
          )}
          <PlaybackStatistics
            model={statistics}
            range={range}
            accounts={accounts}
            history={(account) =>
              change({ account, tab: "history", query: "", library: "" })
            }
          />
        </>
      ) : (
        <PlaybackHistory
          model={history}
          filters={filters}
          accounts={accounts}
          change={change}
        />
      )}
    </>
  );
}
