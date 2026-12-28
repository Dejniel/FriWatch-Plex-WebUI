import {
  Alert,
  AlertTitle,
  Box,
  Button,
  LinearProgress,
  Paper,
  Typography,
} from "@mui/material";
import { playbackReportError } from "../api/playbackReports";
import {
  playbackHours,
  type PlaybackAccount,
  type ReportRange,
  summarizePlayback,
} from "../model/playbackReports";
import { usePlaybackStatistics } from "../model/usePlaybackReports";
import { PlaybackHoursChart } from "./PlaybackHoursChart";
import { PlaybackUserRanking } from "./PlaybackUserRanking";

export function PlaybackStatistics({
  account,
  model,
  range,
  accounts,
  history,
}: {
  account: string;
  model: ReturnType<typeof usePlaybackStatistics>;
  range: ReportRange;
  accounts: PlaybackAccount[];
  history: (account: string) => void;
}) {
  const { query, summary } = model;
  const estimated = query.data?.source === "history";
  const newer = query.data?.newerHistory;
  const newerSummary = summarizePlayback(newer?.rows ?? [], account);
  const hasTime =
    summary.plays === 0 || summary.missingDurations < summary.plays;
  return (
    <>
      {query.isFetching && (
        <LinearProgress
          aria-label="Loading playback statistics"
          sx={{ mb: 2 }}
        />
      )}
      {query.isError && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        >
          {playbackReportError(query.error)}
        </Alert>
      )}
      {query.data && (
        <>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(3, minmax(0, 1fr))",
              },
              gap: 2,
              mb: 3,
            }}
          >
            {[
              [
                estimated ? "Estimated playback hours" : "Playback hours",
                hasTime ? `${playbackHours(summary.seconds)} h` : "—",
              ],
              ["Plays", summary.plays.toLocaleString()],
              ["Active users", String(summary.users.length)],
            ].map(([label, value]) => (
              <Paper key={label} variant="outlined" sx={{ p: 2, minWidth: 0 }}>
                <Typography color="text.secondary">{label}</Typography>
                <Typography variant="h4" sx={{ overflowWrap: "anywhere" }}>
                  {value}
                </Typography>
              </Paper>
            ))}
          </Box>
          {estimated ? (
            <Alert severity="info" sx={{ mb: 3 }}>
              <AlertTitle>Estimated from watch history</AlertTitle>
              Hours use full title runtimes, not measured viewing time. Pauses,
              seeking and partial viewing are not reflected. Only history
              retained by Plex is included.
              {summary.missingDurations > 0 && (
                <Box component="p" sx={{ mb: 0 }}>
                  Runtime unavailable for {summary.missingDurations} of{" "}
                  {summary.plays} plays. Those plays are counted but excluded
                  from estimated hours.
                </Box>
              )}
            </Alert>
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Time reported by Plex, summed across users and devices. Only data
              retained by your server is included.
              {query.data.snapshot &&
                ` Saved copy from ${new Date(query.data.snapshot.importedAt).toLocaleString()}.`}
            </Typography>
          )}
          {newer?.error && (
            <Alert severity="warning" sx={{ mb: 3 }}>
              Saved statistics are available. Newer watch history could not be
              loaded: {newer.error}
            </Alert>
          )}
          {newerSummary.plays > 0 && (
            <Alert severity="info" sx={{ mb: 3 }}>
              <AlertTitle>New watch history since the saved copy</AlertTitle>
              {newerSummary.plays} new history entries ·{" "}
              {newerSummary.missingDurations < newerSummary.plays
                ? `${playbackHours(newerSummary.seconds)} h in estimated full title runtimes.`
                : "Title runtimes unavailable."}{" "}
              This is shown separately from measured time because ongoing
              sessions may already be partly included in the saved copy.
              {newerSummary.missingDurations > 0 &&
                ` Runtime unavailable for ${newerSummary.missingDurations} entries.`}
            </Alert>
          )}
          {summary.users.length > 0 ? (
            <>
              {hasTime && (
                <PlaybackHoursChart
                  buckets={summary.buckets}
                  range={range}
                  estimated={estimated}
                />
              )}
              <PlaybackUserRanking
                users={summary.users}
                seconds={summary.seconds}
                accounts={accounts}
                history={history}
                estimated={estimated}
              />
            </>
          ) : (
            <Typography color="text.secondary">
              No playback statistics for this selection.
            </Typography>
          )}
        </>
      )}
    </>
  );
}
