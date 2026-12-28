import { Alert, Box, Button, LinearProgress, Typography } from "@mui/material";
import type { usePlaybackSnapshot } from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";

export function PlaybackStatisticsCopy({
  model,
}: {
  model: ReturnType<typeof usePlaybackSnapshot>;
}) {
  const { query, mutation } = model;
  const running = query.data?.import.state === "running";
  const snapshot = query.data?.snapshot;
  const error = mutation.error ?? (query.isError ? query.error : undefined);
  return (
    <Box sx={{ mb: 3 }}>
      <Box
        sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2 }}
      >
        <Button
          variant="outlined"
          disabled={running || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {running || mutation.isPending
            ? "Importing statistics…"
            : snapshot
              ? "Refresh saved statistics"
              : "Download Plex statistics"}
        </Button>
        <Typography variant="body2" color="text.secondary">
          {snapshot
            ? `Saved ${new Date(snapshot.importedAt).toLocaleString()}`
            : "Save measured viewing time from your Plex server."}
        </Typography>
      </Box>
      {running && (
        <LinearProgress aria-label="Importing Plex statistics" sx={{ mt: 2 }} />
      )}
      {(query.data?.import.error || error) && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {error ? playbackReportError(error) : query.data?.import.error}
        </Alert>
      )}
      {!snapshot && (
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          sx={{ mt: 1 }}
        >
          The export is processed by FriWatch. Only statistics and user names
          are kept locally.
        </Typography>
      )}
    </Box>
  );
}
