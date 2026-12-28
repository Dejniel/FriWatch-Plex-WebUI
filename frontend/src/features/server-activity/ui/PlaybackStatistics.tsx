import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Paper,
  Typography,
} from "@mui/material";
import { useServerSession } from "features/session/model";
import { PlexRequestError } from "shared/api/PlexClient";
import { playbackReportError } from "../api/playbackReports";
import {
  playbackHours,
  type PlaybackAccount,
  type ReportRange,
} from "../model/playbackReports";
import { usePlaybackStatistics } from "../model/usePlaybackReports";
import { PlaybackHoursChart } from "./PlaybackHoursChart";
import { PlaybackUserRanking } from "./PlaybackUserRanking";

export function PlaybackStatistics({
  account,
  range,
  accounts,
  history,
}: {
  account: string;
  range: ReportRange;
  accounts: PlaybackAccount[];
  history: (account: string) => void;
}) {
  const { query, summary } = usePlaybackStatistics(range, account);
  const subscribed = useServerSession(
    (state) => state.server?.myPlexSubscription,
  );
  const subscriptionRequired =
    query.error instanceof PlexRequestError &&
    query.error.status === 404 &&
    subscribed === false;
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
          severity={subscriptionRequired ? "info" : "warning"}
          sx={{ mb: 2 }}
          action={
            subscriptionRequired ? undefined : (
              <Button onClick={() => void query.refetch()}>Retry</Button>
            )
          }
        >
          {subscriptionRequired
            ? "Plex does not provide playback statistics without the server owner's Plex Pass subscription. Live activity and available watch history can still be viewed."
            : playbackReportError(query.error)}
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
              ["Playback hours", `${playbackHours(summary.seconds)} h`],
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
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Time reported by Plex, summed across users and devices. Only data
            retained by your server is included.
          </Typography>
          {summary.users.length > 0 ? (
            <>
              <PlaybackHoursChart buckets={summary.buckets} range={range} />
              <PlaybackUserRanking
                users={summary.users}
                seconds={summary.seconds}
                accounts={accounts}
                history={history}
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
