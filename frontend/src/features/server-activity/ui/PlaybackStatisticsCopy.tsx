import { Alert, Box, Button, LinearProgress, Typography } from "@mui/material";
import type { usePlaybackSnapshot } from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";

export function PlaybackStatisticsCopy({
  model,
  importedAt,
}: {
  model: ReturnType<typeof usePlaybackSnapshot>;
  importedAt?: number;
}) {
  const { query, mutation } = model;
  const job = query.data?.import;
  const running = job?.state === "running";
  const savedAt = query.data?.snapshot?.importedAt ?? importedAt;
  const hasSaved = savedAt !== undefined;
  const error = mutation.error ?? (query.isError ? query.error : undefined);
  const message = error
    ? playbackReportError(error)
    : job?.state === "failed"
      ? job.error
      : undefined;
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
            : hasSaved
              ? "Refresh saved statistics"
              : "Download Plex statistics"}
        </Button>
        <Typography variant="body2" color="text.secondary">
          {hasSaved
            ? `Saved ${new Date(savedAt).toLocaleString()}`
            : "Save measured viewing time from your Plex server."}
        </Typography>
      </Box>
      {running && (
        <LinearProgress aria-label="Importing Plex statistics" sx={{ mt: 2 }} />
      )}
      {message && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {message}
        </Alert>
      )}
      {!hasSaved && (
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
