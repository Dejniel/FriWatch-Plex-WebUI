import { Box, Tooltip, Typography } from "@mui/material";
import {
  playbackHours,
  playbackTimeline,
  type PlaybackSummary,
  type ReportRange,
} from "../model/playbackReports";

export function PlaybackHoursChart({
  buckets,
  range,
  estimated = false,
}: {
  buckets: PlaybackSummary["buckets"];
  range: ReportRange;
  estimated?: boolean;
}) {
  const title = estimated
    ? "Estimated playback hours over time"
    : "Playback hours over time";
  const timeline = playbackTimeline(buckets, range);
  const maximum = Math.max(1, ...timeline.map((bucket) => bucket.seconds));
  const ticks = timeline.length
    ? [
        ...new Set([
          0,
          Math.floor((timeline.length - 1) / 2),
          timeline.length - 1,
        ]),
      ]
    : [];
  const date = new Intl.DateTimeFormat(undefined, {
    timeZone: "UTC",
    year: range.timespan === 3 ? undefined : "numeric",
    month: range.timespan === 0 ? undefined : "short",
    day: range.timespan === 3 ? "numeric" : undefined,
  });
  return (
    <>
      <Typography variant="h6" component="h2">
        {title}
      </Typography>
      <Box
        role="list"
        aria-label={title}
        sx={{
          display: "grid",
          gridTemplateColumns: `repeat(${timeline.length}, minmax(0, 1fr))`,
          gap: { xs: 0.25, sm: 0.75 },
          alignItems: "end",
          pt: 2,
        }}
      >
        {timeline.map((bucket) => {
          const label = `${date.format(bucket.at * 1000)}: ${playbackHours(bucket.seconds)} h`;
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
          display: "flex",
          justifyContent: ticks.length === 1 ? "center" : "space-between",
          gap: 1,
          mb: 3,
        }}
      >
        {ticks.map((index) => (
          <Typography
            key={timeline[index].at}
            variant="caption"
            color="text.secondary"
            noWrap
            title={date.format(timeline[index].at * 1000)}
            sx={{ minWidth: 0 }}
          >
            {date.format(timeline[index].at * 1000)}
          </Typography>
        ))}
      </Box>
    </>
  );
}
