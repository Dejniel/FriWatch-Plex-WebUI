import {
  Typography,
  Box,
  FormControl,
  InputLabel,
  MenuItem,
  FormHelperText,
} from "@mui/material";
import { NavigationSelect } from "shared/ui/NavigationWidgets";
import { gamepadMode } from "shared/lib/gamepadInput";
import { useUserSettings } from "../model/userSettings";
import CheckBoxOption from "./CheckBoxOption";

function SettingsPlayback() {
  const { settings, setSetting } = useUserSettings();

  return (
    <>
      <Typography variant="h4">Experience - Playback</Typography>

      <Box
        sx={{
          mt: 2,
          width: "100%",
          height: "40px",
          backgroundColor: "#181818",
          borderRadius: "10px",
        }}
      />

      <Box sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 2 }}>
        <FormControl sx={{ width: "100%", maxWidth: "28rem" }}>
          <InputLabel id="gamepad-navigation-label">
            Controller navigation
          </InputLabel>
          <NavigationSelect
            labelId="gamepad-navigation-label"
            label="Controller navigation"
            value={gamepadMode(settings.GAMEPAD_NAVIGATION)}
            onChange={(event) =>
              void setSetting("GAMEPAD_NAVIGATION", event.target.value)
            }
          >
            <MenuItem value="auto">Automatic — activate when used</MenuItem>
            <MenuItem value="on">On — keep controller focus visible</MenuItem>
            <MenuItem value="off">Off</MenuItem>
          </NavigationSelect>
          <FormHelperText>
            Use the D-pad or left stick to move, A / Cross to select, B / Circle
            to go back and X / Square for item actions. Menu / Options pauses or
            resumes video.
          </FormHelperText>
        </FormControl>
        <CheckBoxOption
          title="Arrow-key navigation"
          subtitle="Use arrows to move, Enter to select and Esc to go back. Space opens card actions and pauses video. Enter on the video reveals its controls; Menu / Shift+F10 opens settings. Text fields keep normal typing."
          checked={settings.ARROW_KEY_NAVIGATION === "true"}
          onChange={(checked) =>
            void setSetting("ARROW_KEY_NAVIGATION", String(checked))
          }
        />
        <CheckBoxOption
          title="Disable Watchscreen Darkening"
          subtitle="Disables the darkening effect when interacting with the watchscreen."
          checked={settings.DISABLE_WATCHSCREEN_DARKENING === "true"}
          onChange={() => {
            setSetting(
              "DISABLE_WATCHSCREEN_DARKENING",
              settings["DISABLE_WATCHSCREEN_DARKENING"] === "true"
                ? "false"
                : "true",
            );
          }}
        />

        <CheckBoxOption
          title="Auto-Match Tracks"
          subtitle="Automatically select subtitles and audio tracks based on your previous choices. (Same language for each episode of a show)"
          checked={settings.AUTO_MATCH_TRACKS === "true"}
          onChange={() => {
            setSetting(
              "AUTO_MATCH_TRACKS",
              settings["AUTO_MATCH_TRACKS"] === "true" ? "false" : "true",
            );
          }}
        />

        <CheckBoxOption
          title="Auto-Play Next Episode"
          subtitle="Automatically play the next episode when the current one ends."
          checked={settings.AUTO_NEXT_EP === "true"}
          onChange={() => {
            setSetting(
              "AUTO_NEXT_EP",
              settings["AUTO_NEXT_EP"] === "true" ? "false" : "true",
            );
          }}
        />
      </Box>
    </>
  );
}

export default SettingsPlayback;
