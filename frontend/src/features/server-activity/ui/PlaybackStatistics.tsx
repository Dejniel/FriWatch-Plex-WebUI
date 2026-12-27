import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from "@mui/material";
import { playbackReportError } from "../api/playbackReports";
import {
  accountName,
  playbackHours,
  playbackTimeline,
  type PlaybackAccount,
  type ReportFilters,
  type ReportRange,
} from "../model/playbackReports";
import { usePlaybackStatistics } from "../model/usePlaybackReports";

export function PlaybackStatistics({
  filters,
  range,
  accounts,
  history,
}: {
  filters: ReportFilters;
  range: ReportRange;
  accounts: PlaybackAccount[];
  history: (account: string) => void;
}) {
  const { query, summary } = usePlaybackStatistics(range, filters.account);
  const timeline = playbackTimeline(summary.buckets, range);
  const maximum = Math.max(
    1,
    ...summary.buckets.map((bucket) => bucket.seconds),
  );
  const date = (at: number) =>
    new Date(at * 1000).toLocaleDateString(undefined, {
      timeZone: "UTC",
      year: range.timespan === 3 ? undefined : "numeric",
      month: range.timespan === 0 ? undefined : "short",
      day: range.timespan === 3 ? "numeric" : undefined,
    });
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
              <Typography variant="h6" component="h2">
                Playback hours over time
              </Typography>
              <Box
                role="list"
                aria-label="Playback hours over time"
                sx={{
                  display: "flex",
                  gap: 0.75,
                  alignItems: "end",
                  minHeight: "13rem",
                  overflowX: "auto",
                  py: 2,
                  mb: 3,
                }}
              >
                {timeline.map((bucket) => {
                  const label = `${date(bucket.at)}: ${playbackHours(bucket.seconds)} h`;
                  return (
                    <Tooltip key={bucket.at} title={label}>
                      <Box
                        role="listitem"
                        tabIndex={0}
                        aria-label={label}
                        sx={{
                          flex: "1 0 1.5rem",
                          maxWidth: "5rem",
                          textAlign: "center",
                          borderRadius: 1,
                        }}
                      >
                        <Box
                          sx={{
                            height: "9rem",
                            display: "flex",
                            alignItems: "end",
                            mb: 1,
                          }}
                        >
                          <Box
                            sx={{
                              width: "100%",
                              bgcolor: "primary.main",
                              height: `${bucket.seconds ? Math.max(1, (bucket.seconds / maximum) * 100) : 0}%`,
                              borderRadius: "3px 3px 0 0",
                            }}
                          />
                        </Box>
                        <Typography
                          variant="caption"
                          sx={{
                            writingMode:
                              timeline.length > 15 ? "vertical-rl" : undefined,
                            height: timeline.length > 15 ? "4.5rem" : "2.5rem",
                            mx: "auto",
                          }}
                        >
                          {date(bucket.at)}
                        </Typography>
                      </Box>
                    </Tooltip>
                  );
                })}
              </Box>
              <Typography variant="h6" component="h2">
                Users
              </Typography>
              <TableContainer>
                <Table aria-label="Playback by user" size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>User</TableCell>
                      <TableCell align="right">Hours</TableCell>
                      <TableCell align="right">Plays</TableCell>
                      <TableCell align="right">Share</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {summary.users.map((user) => (
                      <TableRow key={user.accountId}>
                        <TableCell>
                          <Button
                            onClick={() => history(user.accountId)}
                            sx={{
                              textTransform: "none",
                              justifyContent: "start",
                            }}
                          >
                            {accountName(accounts, user.accountId)}
                          </Button>
                        </TableCell>
                        <TableCell align="right">
                          {playbackHours(user.seconds)}
                        </TableCell>
                        <TableCell align="right">
                          {user.plays.toLocaleString()}
                        </TableCell>
                        <TableCell align="right">
                          {summary.seconds
                            ? Math.round((user.seconds / summary.seconds) * 100)
                            : 0}
                          %
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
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
