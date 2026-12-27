import {
  Alert,
  Box,
  Button,
  LinearProgress,
  Link,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { useLibraries } from "entities/library/model";
import { mediaItemTo } from "shared/lib/navigation";
import {
  accountName,
  type PlaybackAccount,
  type ReportFilters,
  type ReportRange,
} from "../model/playbackReports";
import { usePlaybackHistory } from "../model/usePlaybackReports";
import { playbackReportError } from "../api/playbackReports";

export function PlaybackHistory({
  filters,
  range,
  accounts,
  change,
}: {
  filters: ReportFilters;
  range: ReportRange;
  accounts: PlaybackAccount[];
  change: (patch: Record<string, string>) => void;
}) {
  const model = usePlaybackHistory(filters, range);
  const libraries = useLibraries();
  const location = useLocation();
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
      <TableContainer>
        <Table aria-label="Playback history" size="small">
          <TableHead>
            <TableRow>
              <TableCell>Played at</TableCell>
              <TableCell>User</TableCell>
              <TableCell>Title</TableCell>
              <TableCell>Library</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {model.items.map((item) => {
              const to = item.ratingKey
                ? mediaItemTo(location, { ...item, ratingKey: item.ratingKey })
                : null;
              return (
                <TableRow key={item.id}>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>
                    <time
                      dateTime={new Date(item.viewedAt * 1000).toISOString()}
                    >
                      {new Date(item.viewedAt * 1000).toLocaleString()}
                    </time>
                  </TableCell>
                  <TableCell>{accountName(accounts, item.accountId)}</TableCell>
                  <TableCell sx={{ minWidth: "12rem" }}>
                    {to ? (
                      <Link component={RouterLink} to={to}>
                        {item.title}
                      </Link>
                    ) : (
                      item.title
                    )}
                    {item.subtitle && (
                      <Typography variant="body2" color="text.secondary">
                        {item.subtitle}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    {item.librarySectionID === undefined
                      ? "—"
                      : (names.get(String(item.librarySectionID)) ??
                        `Library ${item.librarySectionID}`)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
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
