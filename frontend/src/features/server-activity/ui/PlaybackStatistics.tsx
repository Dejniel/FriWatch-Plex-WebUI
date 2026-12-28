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
  hasPlaybackTime,
  type PlaybackAccount,
  type ReportRange,
} from "../model/playbackReports";
import type { usePlaybackStatistics } from "../model/usePlaybackReports";
import { PlaybackHoursChart } from "./PlaybackHoursChart";
import { PlaybackUserRanking } from "./PlaybackUserRanking";

export function PlaybackStatistics({
  model,
  range,
  accounts,
  history,
}: {
  model: ReturnType<typeof usePlaybackStatistics>;
  range: ReportRange;
  accounts: PlaybackAccount[];
  history: (account: string) => void;
}) {
  const { query, estimates, summary, estimated, snapshot, hasData } = model;
  const hasTime = hasPlaybackTime(summary);
  const includesEstimates = estimated || summary.estimatedPlays > 0;
  return (
    <>
      {(query.isFetching || (estimated && estimates.isFetching)) && (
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
      {(estimated || snapshot) && estimates.isError && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={
            <Button onClick={() => void estimates.refetch()}>
              {snapshot ? "Retry history" : "Retry"}
            </Button>
          }
        >
          {snapshot
            ? "Saved statistics are available. Newer watch history could not be loaded: "
            : ""}
          {playbackReportError(estimates.error)}
        </Alert>
      )}
      {hasData && (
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
                hasTime
                  ? `${includesEstimates ? "≈ " : ""}${playbackHours(summary.seconds)} h`
                  : "—",
                snapshot && summary.estimatedSeconds > 0
                  ? `${playbackHours(summary.estimatedSeconds)} h estimated`
                  : undefined,
              ],
              [
                "Plays",
                summary.plays.toLocaleString(),
                snapshot && summary.estimatedPlays > 0
                  ? `${summary.estimatedPlays.toLocaleString()} from newer watch history`
                  : undefined,
              ],
              ["Active users", String(summary.users.length)],
            ].map(([label, value, detail]) => (
              <Paper
                key={label}
                component="section"
                aria-label={label}
                variant="outlined"
                sx={{ p: 2, minWidth: 0 }}
              >
                <Typography color="text.secondary">{label}</Typography>
                <Typography variant="h4" sx={{ overflowWrap: "anywhere" }}>
                  {value}
                </Typography>
                {detail && (
                  <Typography variant="body2" color="text.secondary">
                    {detail}
                  </Typography>
                )}
              </Paper>
            ))}
          </Box>
          {includesEstimates && (
            <Alert severity="info" sx={{ mb: 3 }}>
              <AlertTitle>
                {estimated
                  ? "Estimated from watch history"
                  : "Includes watch history estimates"}
              </AlertTitle>
              {estimated
                ? "Hours use full title runtimes, not measured viewing time. Pauses, seeking and partial viewing are not reflected. Only history retained by Plex is included."
                : "Newer history is added using full title runtimes; partial or overlapping sessions can overstate time. Refresh saved statistics to replace estimates with measured data."}
              {summary.missingDurations > 0 && (
                <Box component="p" sx={{ mb: 0 }}>
                  Runtime unavailable for {summary.missingDurations} of{" "}
                  {summary.estimatedPlays} history entries. Those plays are
                  counted but excluded from estimated hours.
                </Box>
              )}
            </Alert>
          )}
          {!estimated && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              {snapshot
                ? `Saved copy from ${new Date(snapshot.importedAt).toLocaleString()}. Newer watch history is checked automatically every five minutes while this view is open.`
                : "Time reported by Plex, summed across users and devices. Only data retained by your server is included."}
            </Typography>
          )}
          {snapshot && estimates.isFetching && (
            <LinearProgress
              aria-label="Loading newer watch history"
              sx={{ mb: 2 }}
            />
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
