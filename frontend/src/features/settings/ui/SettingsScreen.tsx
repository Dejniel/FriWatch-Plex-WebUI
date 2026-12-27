import { Box } from "@mui/material";
import { Navigate, Route, Routes } from "react-router-dom";
import SettingsInfo from "./SettingsInfo";
import SettingsPlayback from "./SettingsPlayback";
import SettingsAccount from "./SettingsAccount";
import SettingsPlexHome from "./SettingsPlexHome";
import SettingsSharing from "./SettingsSharing";
import SettingsLibrariesAdmin from "./SettingsLibrariesAdmin";
import SettingsServer from "./SettingsServer";
import { useCanManageServer } from "features/session/public";
import { ServerActivityScreen } from "features/server-activity/public";
import { CONTENT_COLUMN_WIDTH, PAGE_GUTTER } from "shared/ui/layout";
import { SettingsNavigation } from "./SettingsNavigation";
import { NotFoundState } from "shared/ui/NotFoundState";

function SettingsScreen() {
  const canManageServer = useCanManageServer();

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: CONTENT_COLUMN_WIDTH,
        mx: "auto",
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          md: "240px minmax(0, 1fr)",
        },
        alignItems: "start",
        gap: { xs: 2, md: 3 },
        pt: "88px",
        px: PAGE_GUTTER,
        pb: 3,
      }}
    >
      <SettingsNavigation canManage={canManageServer} />

      <Box
        sx={{
          width: "100%",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          justifyContent: "flex-start",
          backgroundColor: "#18181855",
          p: { xs: 2, sm: 3 },
          borderRadius: "10px",
        }}
      >
        <Routes>
          <Route index element={<Navigate to="/settings/account" replace />} />
          <Route path="/info" element={<SettingsInfo />} />
          <Route path="/account" element={<SettingsAccount />} />
          <Route path="/plex-home" element={<SettingsPlexHome />} />
          <Route path="/sharing" element={<SettingsSharing />} />
          <Route path="/server" element={<SettingsServer />} />
          <Route path="/activity" element={<ServerActivityScreen />} />
          <Route
            path="/manage-libraries"
            element={<SettingsLibrariesAdmin />}
          />

          <Route path="/experience-playback" element={<SettingsPlayback />} />
          <Route
            path="/experience-recommendations"
            element={<Navigate to="/settings/experience-playback" replace />}
          />
          <Route
            path="/experience-libraries"
            element={<Navigate to="/settings/manage-libraries" replace />}
          />
          <Route path="*" element={<NotFoundState />} />
        </Routes>
      </Box>
    </Box>
  );
}

export default SettingsScreen;
