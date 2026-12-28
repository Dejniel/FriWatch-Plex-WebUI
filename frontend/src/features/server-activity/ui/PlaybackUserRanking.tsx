import { ChevronRightRounded } from "@mui/icons-material";
import {
  Box,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  accountName,
  playbackHours,
  hasPlaybackTime,
  type PlaybackAccount,
  type PlaybackSummary,
} from "../model/playbackReports";

export function PlaybackUserRanking({
  users,
  seconds,
  accounts,
  history,
  estimated = false,
}: {
  users: PlaybackSummary["users"];
  seconds: number;
  accounts: PlaybackAccount[];
  history: (account: string) => void;
  estimated?: boolean;
}) {
  return (
    <>
      <Typography variant="h6" component="h2">
        Users
      </Typography>
      <TableContainer>
        <Table aria-label="Playback by user" size="small">
          <TableHead>
            <TableRow>
              <TableCell>User</TableCell>
              <TableCell align="right">
                {estimated ? "Estimated hours" : "Hours"}
              </TableCell>
              <TableCell align="right">Plays</TableCell>
              <TableCell align="right">Share</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((user) => {
              const name = accountName(accounts, user.accountId);
              const hasTime = hasPlaybackTime(user);
              return (
                <TableRow key={user.accountId}>
                  <TableCell sx={{ minWidth: "5rem" }}>
                    <Button
                      onClick={() => history(user.accountId)}
                      aria-label={`View watch history for ${name}`}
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
                        {name}
                      </Box>
                      <Box
                        component="span"
                        sx={{
                          display: "inline-flex",
                          alignItems: "center",
                          fontSize: "0.8125rem",
                          whiteSpace: "nowrap",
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
                    {hasTime
                      ? `${user.estimatedPlays ? "≈ " : ""}${playbackHours(user.seconds)}`
                      : "—"}
                    {user.estimatedSeconds > 0 && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        {playbackHours(user.estimatedSeconds)} h estimated
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {user.plays.toLocaleString()}
                    {user.missingDurations > 0 && (
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block" }}
                      >
                        {user.missingDurations} without runtime
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {hasTime
                      ? `${seconds ? Math.round((user.seconds / seconds) * 100) : 0}%`
                      : "—"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </>
  );
}
