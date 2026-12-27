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
import { ChevronRightRounded } from "@mui/icons-material";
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
  const ticks = timeline.length
    ? [
        ...new Set([
          0,
          Math.floor((timeline.length - 1) / 2),
          timeline.length - 1,
        ]),
      ].map((index) => timeline[index])
    : [];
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
                  display: "grid",
                  gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))`,
                  gap: { xs: 0.25, sm: 0.75 },
                  alignItems: "end",
                  pt: 2,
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
                          minWidth: 0,
                          width: "100%",
                          maxWidth: "5rem",
                          justifySelf: "center",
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
                      </Box>
                    </Tooltip>
                  );
                })}
              </Box>
              <Box
                aria-hidden
                sx={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${ticks.length}, minmax(0, 1fr))`,
                  gap: 1,
                  mb: 3,
                }}
              >
                {ticks.map((tick, index) => (
                  <Typography
                    key={tick.at}
                    variant="caption"
                    color="text.secondary"
                    noWrap
                    title={date(tick.at)}
                    sx={{
                      textAlign:
                        ticks.length === 1
                          ? "center"
                          : index === 0
                            ? "left"
                            : index === ticks.length - 1
                              ? "right"
                              : "center",
                    }}
                  >
                    {date(tick.at)}
                  </Typography>
                ))}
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
                            aria-label={`View watch history for ${accountName(accounts, user.accountId)}`}
                            sx={{
                              textTransform: "none",
                              minWidth: 0,
                              minHeight: 44,
                              px: 0,
                              textAlign: "left",
                              display: "inline-flex",
                              flexDirection: "column",
                              alignItems: "flex-start",
                              overflowWrap: "anywhere",
                            }}
                          >
                            <Box
                              component="span"
                              sx={{ color: "text.primary", fontWeight: 600 }}
                            >
                              {accountName(accounts, user.accountId)}
                            </Box>
                            <Box
                              component="span"
                              sx={{
                                display: "inline-flex",
                                alignItems: "center",
                                fontSize: "0.8125rem",
                              }}
                            >
                              History
                              <ChevronRightRounded
                                sx={{ fontSize: "1rem", flexShrink: 0 }}
                              />
                            </Box>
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
