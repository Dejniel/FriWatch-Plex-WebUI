import {
  Alert,
  Box,
  Button,
  LinearProgress,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import { useLibraries } from "entities/library/model";
import {
  type PlaybackAccount,
  type ReportFilters,
  type ReportRange,
  type ReportUpdate,
} from "../model/playbackReports";
import { usePlaybackHistory } from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";
import { PlaybackHistoryEntries } from "./PlaybackHistoryEntries";

export function PlaybackHistory({
  filters,
  range,
  accounts,
  change,
}: {
  filters: ReportFilters;
  range: ReportRange;
  accounts: PlaybackAccount[];
  change: (patch: ReportUpdate) => void;
}) {
  const model = usePlaybackHistory(filters, range);
  const libraries = useLibraries();
  const names = new Map(
    libraries.data?.map((library) => [library.key, library.title]),
  );
  return (
    <>
      <TextField
        select
        label="Library"
        slotProps={{
          inputLabel: { shrink: true },
          select: { displayEmpty: true },
        }}
        value={filters.library}
        onChange={(event) => change({ library: event.target.value })}
        sx={{ minWidth: "12rem", mb: 2 }}
      >
        <MenuItem value="">All libraries</MenuItem>
        {filters.library && !names.has(filters.library) && (
          <MenuItem value={filters.library}>Library {filters.library}</MenuItem>
        )}
        {libraries.data?.map((library) => (
          <MenuItem key={library.key} value={library.key}>
            {library.title}
          </MenuItem>
        ))}
      </TextField>
      {libraries.isError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Library names are unavailable. History is still shown.
        </Alert>
      )}
      {model.query.isFetching && (
        <LinearProgress aria-label="Loading playback history" sx={{ mb: 2 }} />
      )}
      {model.query.isError && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={<Button onClick={() => void model.retry()}>Retry</Button>}
        >
          {playbackReportError(model.query.error)}
        </Alert>
      )}
      <PlaybackHistoryEntries
        items={model.items}
        accounts={accounts}
        libraries={names}
      />
      {!model.items.length &&
        !model.query.isFetching &&
        !model.query.isError &&
        !model.more && (
          <Typography color="text.secondary" sx={{ my: 3 }}>
            No playback history for this selection.
          </Typography>
        )}
      <Box
        sx={{
          display: "flex",
          gap: 2,
          alignItems: "center",
          flexWrap: "wrap",
          mt: 2,
        }}
      >
        {model.more && (
          <Button
            disabled={model.query.isFetching || model.query.isError}
            onClick={model.loadMore}
          >
            Load more
          </Button>
        )}
        <Typography variant="body2" color="text.secondary" role="status">
          {model.query.isFetching && filters.query ? "Searching history… " : ""}
          {model.items.length} shown · {model.checked} records checked
        </Typography>
      </Box>
    </>
  );
}
