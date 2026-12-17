import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { gamepadMode } from "shared/lib/gamepadInput";
import { BigReader } from "shared/ui";
import { LibraryScreen } from "features/library/public";
import { TitleDetailsScreen } from "features/title-details/public";
import { WatchTogetherFeature } from "features/watch-together/public";
import {
  SessionGate,
  useAuthSession,
  useServerSession,
} from "features/session/public";
import { MusicProvider } from "features/music/public";
import { useUserSettings } from "features/settings/model";
import {
  DirectionalNavigationProvider,
  useDirectionalNavigation,
} from "shared/ui/DirectionalNavigation";
import { useCatalogScrollRestoration } from "./useCatalogScrollRestoration";
import Startup, { useStartupState } from "./startup/Startup";
import AppRoutes from "./AppRoutes";
import { usePlexSynchronization } from "./usePlexSynchronization";

function AppManager() {
  const loading = useStartupState((state) => state.loading);
  const serverName = useServerSession((state) => state.server?.friendlyName);

  useEffect(() => {
    document.title = serverName ? `FriWatch - ${serverName}` : "FriWatch";
  }, [serverName]);

  if (loading) return <Startup />;

  return (
    <SessionGate>
      <App />
    </SessionGate>
  );
}

function CatalogNavigationHistory() {
  const { active } = useDirectionalNavigation();
  useCatalogScrollRestoration(active);
  return null;
}

function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const directional = useUserSettings(
    (state) => state.settings.ARROW_KEY_NAVIGATION === "true",
  );
  const gamepad = useUserSettings((state) =>
    gamepadMode(state.settings.GAMEPAD_NAVIGATION),
  );
  const goBack = useCallback(() => {
    if (window.history.state?.idx > 0) navigate(-1);
    else if (location.pathname !== "/") navigate("/");
  }, [location.pathname, navigate]);
  const sessionRevision = useAuthSession((state) => state.revision);
  usePlexSynchronization(sessionRevision);

  return (
    <DirectionalNavigationProvider
      enabled={directional}
      gamepad={gamepad}
      onBack={goBack}
    >
      <CatalogNavigationHistory />
      <BigReader />
      <WatchTogetherFeature />
      <LibraryScreen />
      <TitleDetailsScreen />
      <MusicProvider>
        <AppRoutes />
      </MusicProvider>
    </DirectionalNavigationProvider>
  );
}

export default AppManager;
