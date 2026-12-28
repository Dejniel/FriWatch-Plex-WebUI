import { useEffect, useState } from "react";
import { Box, Button, MenuItem, TextField } from "@mui/material";
import {
  accountName,
  reportPeriods,
  type PlaybackAccount,
  type ReportFilters,
  type ReportPeriod,
  type ReportUpdate,
} from "../model/playbackReports";

export function PlaybackReportFilters({
  filters,
  accounts,
  history,
  change,
}: {
  filters: ReportFilters;
  accounts: PlaybackAccount[];
  history: boolean;
  change: (patch: ReportUpdate) => void;
}) {
  const [draft, setDraft] = useState(filters.query);
  useEffect(() => setDraft(filters.query), [filters.query]);
  const accountOptions =
    accounts.some((account) => account.id === filters.account) ||
    !filters.account
      ? accounts
      : [...accounts, { id: filters.account }];
  return (
    <Box
      component="form"
      role="search"
      aria-label="Playback report filters"
      onSubmit={(event) => {
        event.preventDefault();
        change({ query: draft.trim() });
      }}
      sx={{ display: "flex", flexWrap: "wrap", gap: 2, my: 3 }}
    >
      <TextField
        select
        label="Period"
        value={filters.period}
        onChange={(event) =>
          change({ period: event.target.value as ReportPeriod })
        }
        sx={{ flex: "1 1 11rem" }}
      >
        {Object.entries(reportPeriods).map(([id, label]) => (
          <MenuItem key={id} value={id}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        select
        label="User"
        value={filters.account}
        onChange={(event) => change({ account: event.target.value })}
        slotProps={{
          inputLabel: { shrink: true },
          select: { displayEmpty: true },
        }}
        sx={{ flex: "1 1 11rem" }}
      >
        <MenuItem value="">All users</MenuItem>
        {accountOptions.map((account) => (
          <MenuItem key={account.id} value={account.id}>
            {accountName(accountOptions, account.id)}
          </MenuItem>
        ))}
      </TextField>
      {history && (
        <>
          <TextField
            label="Search titles"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 200 } }}
            sx={{ flex: "2 1 15rem" }}
          />
          <Button type="submit" variant="outlined">
            Search
          </Button>
        </>
      )}
    </Box>
  );
}
