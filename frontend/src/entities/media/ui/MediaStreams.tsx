import { Box, Chip, Stack, Typography } from "@mui/material";
import type { MediaMetadata, MediaPart } from "plex/media";
import { mediaStreamFacts } from "../model/mediaStreams";
import { MediaFacts } from "./MediaFacts";

/** Keep each stream under its actual file, including identical tracks and multipart versions. */
export function MediaStreams({
  part,
  mediaType,
}: {
  part: MediaPart;
  mediaType: MediaMetadata["type"];
}) {
  const streams = part.Stream ?? [];
  if (!streams.length)
    return mediaType === "photo" ? null : (
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Plex did not provide track details for this file.
      </Typography>
    );
  const groups = [
    { type: 1, name: mediaType === "photo" ? "Image" : "Video" },
    { type: 2, name: "Audio" },
    { type: 3, name: "Subtitle" },
  ] as const;
  return (
    <Stack spacing={2} sx={{ mt: 2 }}>
      {groups.map((group) => {
        const tracks = streams.filter(
          (stream) => stream.streamType === group.type,
        );
        if (!tracks.length) return null;
        return (
          <Box key={group.type}>
            <Typography
              component="h4"
              variant="subtitle1"
              sx={{ fontWeight: 600, mb: 1 }}
            >
              {group.name} tracks ({tracks.length})
            </Typography>
            <Stack
              component="ul"
              aria-label={`${group.name} tracks`}
              spacing={1.5}
              sx={{ listStyle: "none", p: 0, m: 0 }}
            >
              {tracks.map((stream, index) => {
                const title =
                  stream.extendedDisplayTitle ||
                  stream.displayTitle ||
                  stream.title;
                const flags = [
                  stream.default && "Default",
                  stream.forced && "Forced",
                  stream.hearingImpaired && "SDH",
                  stream.selected && "Selected in Plex",
                ].filter((flag): flag is string => Boolean(flag));
                return (
                  <Box
                    component="li"
                    key={stream.id ?? index}
                    sx={{
                      p: 1.5,
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 1,
                      minWidth: 0,
                    }}
                  >
                    <Stack
                      direction="row"
                      useFlexGap
                      sx={{
                        alignItems: "center",
                        gap: 1,
                        flexWrap: "wrap",
                        mb: 1.5,
                      }}
                    >
                      <Typography
                        component="h5"
                        variant="subtitle2"
                        sx={{ flex: "1 1 12rem", overflowWrap: "anywhere" }}
                      >
                        {group.name} {index + 1}
                        {title ? ` · ${title}` : ""}
                      </Typography>
                      {flags.map((flag) => (
                        <Chip
                          key={flag}
                          label={flag}
                          size="small"
                          variant="outlined"
                        />
                      ))}
                    </Stack>
                    <MediaFacts facts={mediaStreamFacts(stream)} compact />
                  </Box>
                );
              })}
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}
