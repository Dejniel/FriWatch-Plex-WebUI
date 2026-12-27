import {
  Box,
  Link,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { mediaItemTo } from "shared/lib/navigation";
import {
  accountName,
  type PlaybackAccount,
  type PlaybackHistoryItem,
} from "../model/playbackReports";

export function PlaybackHistoryEntries({
  items,
  accounts,
  libraries,
}: {
  items: PlaybackHistoryItem[];
  accounts: PlaybackAccount[];
  libraries: ReadonlyMap<string, string>;
}) {
  const location = useLocation();
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("sm"));
  const entries = items.map((item) => {
    const to = item.ratingKey
      ? mediaItemTo(location, { ...item, ratingKey: item.ratingKey })
      : null;
    const date = new Date(item.viewedAt * 1000);
    return {
      id: item.id,
      title: to ? (
        <Link component={RouterLink} to={to}>
          {item.title}
        </Link>
      ) : (
        item.title
      ),
      subtitle: item.subtitle,
      user: accountName(accounts, item.accountId),
      time: (
        <time dateTime={date.toISOString()} title={date.toLocaleString()}>
          {date.toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
      ),
      library:
        item.librarySectionID === undefined
          ? "—"
          : (libraries.get(String(item.librarySectionID)) ??
            `Library ${item.librarySectionID}`),
    };
  });
  if (compact)
    return (
      <Box
        component="ul"
        aria-label="Playback history"
        sx={{ listStyle: "none", m: 0, p: 0 }}
      >
        {entries.map((entry) => (
          <Box
            component="li"
            key={entry.id}
            sx={{
              py: 1.5,
              borderBottom: "1px solid",
              borderColor: "divider",
              overflowWrap: "anywhere",
            }}
          >
            <Typography component="div" sx={{ fontWeight: 600 }}>
              {entry.title}
            </Typography>
            {entry.subtitle && (
              <Typography variant="body2" color="text.secondary">
                {entry.subtitle}
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              <Box component="span" sx={{ color: "text.primary" }}>
                {entry.user}
              </Box>{" "}
              · {entry.time}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {entry.library}
            </Typography>
          </Box>
        ))}
      </Box>
    );
  return (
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
          {entries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell sx={{ whiteSpace: "nowrap" }}>{entry.time}</TableCell>
              <TableCell>{entry.user}</TableCell>
              <TableCell sx={{ minWidth: "12rem" }}>
                {entry.title}
                {entry.subtitle && (
                  <Typography variant="body2" color="text.secondary">
                    {entry.subtitle}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{entry.library}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
