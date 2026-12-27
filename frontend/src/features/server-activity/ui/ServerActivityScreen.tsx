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
import {
  usePlaybackAccounts,
  useReportRange,
} from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";
import { CurrentServerActivity } from "./CurrentServerActivity";
import { PlaybackReportFilters } from "./PlaybackReportFilters";
import { PlaybackStatistics } from "./PlaybackStatistics";
import { PlaybackHistory } from "./PlaybackHistory";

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
  const accounts = usePlaybackAccounts();
  const range = useReportRange(filters.period);
  return (
    <>
      {accounts.isError && (
        <Alert
          severity="warning"
          action={
            <Button onClick={() => void accounts.refetch()}>Retry</Button>
          }
        >
          {playbackReportError(accounts.error)} User names may be unavailable.
        </Alert>
      )}
      <PlaybackReportFilters
        filters={filters}
        accounts={accounts.data ?? []}
        history={tab === "history"}
        change={change}
      />
      <Typography
        variant="caption"
        color="text.secondary"
        component="p"
        sx={{ mb: 2 }}
      >
        Calendar periods use UTC.
      </Typography>
      {tab === "statistics" ? (
        <PlaybackStatistics
          account={filters.account}
          range={range}
          accounts={accounts.data ?? []}
          history={(account) =>
            change({ account, tab: "history", query: "", library: "" })
          }
        />
      ) : (
        <PlaybackHistory
          key={JSON.stringify([filters, range])}
          filters={filters}
          range={range}
          accounts={accounts.data ?? []}
          change={change}
        />
      )}
    </>
  );
}
