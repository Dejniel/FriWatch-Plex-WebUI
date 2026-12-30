import { Box } from "@mui/material";
import { useForkRef } from "@mui/material/utils";
import { useRef, type Ref } from "react";
import { VideoSeekSlider } from "react-video-seek-slider";
import { getTranscodeImageURL } from "entities/media/model";
import { focusDirection } from "shared/lib/focusNavigation";
import type { NavigationCommand } from "shared/lib/navigationCommands";
import { useNavigationScope } from "shared/ui/DirectionalNavigation";

export function PlaybackSeekBar({
  duration,
  progress,
  buffered,
  previewPart,
  seekTo,
  seekBy,
  onInteraction,
  ref,
}: {
  duration: number;
  progress: number;
  buffered: number;
  previewPart?: string | number;
  seekTo: (seconds: number) => void;
  seekBy: (seconds: number) => void;
  onInteraction: () => void;
  ref?: Ref<HTMLDivElement>;
}) {
  const root = useRef<HTMLDivElement>(null);
  const move = (command: NavigationCommand | null) => {
    if (command !== "left" && command !== "right") return false;
    onInteraction();
    seekBy(command === "left" ? -10 : 10);
    return true;
  };
  useNavigationScope(root, (command) => {
    if (command !== "accept") return move(command);
    onInteraction();
    return true;
  });
  return (
    <Box
      ref={useForkRef(root, ref)}
      role="slider"
      tabIndex={0}
      aria-label="Playback position"
      aria-valuemin={0}
      aria-valuemax={Math.floor(duration)}
      aria-valuenow={Math.floor(progress)}
      onPointerDown={(event) => {
        if (event.button === 0)
          event.currentTarget.focus({ preventScroll: true });
      }}
      onKeyDown={(event) => {
        if (move(focusDirection(event.nativeEvent))) event.preventDefault();
      }}
      sx={{ flex: 1, height: 18, position: "relative" }}
    >
      <VideoSeekSlider
        max={duration * 1000}
        currentTime={progress * 1000}
        bufferTime={buffered * 1000}
        onChange={(value) => {
          onInteraction();
          seekTo(value / 1000);
        }}
        getPreviewScreenUrl={(value) =>
          previewPart
            ? getTranscodeImageURL(
                `/library/parts/${previewPart}/indexes/sd/${value}`,
                240,
                135,
              )
            : ""
        }
      />
    </Box>
  );
}
