import {
  Alert,
  Box,
  CircularProgress,
  Button,
  Divider,
  Snackbar,
} from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { AppDialog } from "shared/ui";
import TitleReviews from "./TitleReviews";
import TitleReviewEditor from "./TitleReviewEditor";
import TitleOverview from "./TitleOverview";
import TitleDetails from "./TitleDetails";
import { TitleDetailsHeader, DETAILS_GUTTER } from "./TitleDetailsHeader";
import { HeroWatchlistButton } from "features/watchlist/public";
import { ContentState } from "shared/ui/ContentState";
import { QueryErrorAlert } from "shared/ui/QueryErrorAlert";
import TitleMedia from "./TitleMedia";
import {
  openMetadataDialog,
  openMetadataMatchDialog,
  getMediaActionCapabilities,
} from "features/media-actions/public";
import { withoutExtra } from "entities/media/model";
import {
  useAuthSession,
  useCanManageServer,
  useCanDeleteMedia,
  useServerSession,
} from "features/session/model";
import { useTitleExtras } from "../model/useTitleExtras";
import { useTitleDetailsData } from "../model/useTitleDetailsData";
import TitlePrimaryActions from "./TitlePrimaryActions";
import { getReviewMetadataID } from "../model/titleReviewsQuery";
import TitleEpisodes from "./TitleEpisodes";
import TitleDetailsNavigation from "./TitleDetailsNavigation";
import {
  resolveTitleDetailsTab,
  type TitleDetailsTab,
} from "../model/titleDetailsTabs";

const DETAILS_WIDTH = "110rem";
function TitleDetailsScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const canManageServer = useCanManageServer();
  const allowMediaDeletion = useCanDeleteMedia();
  const allowDownloads = useServerSession(
    (state) => state.server?.allowSync === true,
  );
  const [reviewTarget, setReviewTarget] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const sessionRevision = useAuthSession((state) => state.revision);

  const mid = searchParams.get("mid");
  const plexGuid = searchParams.get("pguid");
  const {
    data,
    discoverTitle,
    episodeBrowser,
    languages,
    failure,
    refreshError,
    retry,
    loading,
    resolvedRatingKey,
    setData,
    subtitles,
  } = useTitleDetailsData(mid, plexGuid);
  const tab = resolveTitleDetailsTab(
    searchParams.get("detailsTab"),
    data?.type,
  );
  const setTab = (nextTab: TitleDetailsTab) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (nextTab === "overview") next.delete("detailsTab");
        else next.set("detailsTab", nextTab);
        return next;
      },
      { replace: true },
    );
  const reviewIdentity = `${sessionRevision}:${data?.ratingKey}:${data?.guid}`;
  const writeReview = getReviewMetadataID(data?.guid)
    ? () => setReviewTarget(reviewIdentity)
    : undefined;
  const capabilities = data
    ? getMediaActionCapabilities(data, {
        localItem: true,
        canManageServer,
        allowDownloads,
        allowMediaDeletion,
      })
    : null;
  const {
    extras,
    loading: extrasLoading,
    primaryTrailer,
  } = useTitleExtras(data);

  const closeDetails = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("mid");
    next.delete("pguid");
    next.delete("detailsTab");
    setSearchParams(next);
  };

  useEffect(() => {
    if (!resolvedRatingKey) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("pguid");
        next.set("mid", resolvedRatingKey);
        return next;
      },
      { replace: true },
    );
  }, [resolvedRatingKey, setSearchParams]);

  useEffect(() => {
    setReviewTarget(null);
    setNotice(null);
  }, [mid, plexGuid]);

  const remainingExtras = withoutExtra(extras, primaryTrailer);
  const metadataWasSaved = () => setNotice("Metadata saved");

  if (mid === null && plexGuid === null) return null;

  if (loading)
    return (
      <AppDialog
        open
        onClose={closeDetails}
        maxWidth={DETAILS_WIDTH}
        contentSx={{ p: 0 }}
      >
        <Box
          sx={{
            minHeight: "50vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <CircularProgress />
        </Box>
      </AppDialog>
    );

  if (failure)
    return (
      <AppDialog
        open
        size="compact"
        onClose={closeDetails}
        title="Title details"
      >
        <ContentState
          heading="h2"
          title={failure.title}
          description={failure.description}
          actions={
            <>
              <Button onClick={closeDetails}>Close</Button>
              {failure.retryable && (
                <Button variant="contained" onClick={() => void retry()}>
                  Retry
                </Button>
              )}
            </>
          }
        />
      </AppDialog>
    );

  const displayTitle = data ?? discoverTitle;
  if (!displayTitle) return null;

  return (
    <AppDialog
      open
      onClose={closeDetails}
      maxWidth={DETAILS_WIDTH}
      contentSx={{ p: 0, backgroundColor: "background.default" }}
    >
      <Box
        sx={{
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          justifyContent: "flex-start",
          backgroundColor: "background.default",
          pb: { xs: 6, sm: 4 },
          position: "relative",
        }}
      >
        <QueryErrorAlert error={refreshError} hasData onRetry={retry} />
        <TitleDetailsHeader
          data={displayTitle}
          languages={languages}
          subtitles={subtitles}
          actions={
            data && capabilities ? (
              <TitlePrimaryActions
                capabilities={capabilities}
                data={data}
                onDataChanged={setData}
                onEditMetadata={() =>
                  openMetadataDialog(data, metadataWasSaved)
                }
                onMatch={() =>
                  openMetadataMatchDialog(data, () =>
                    setNotice("Match applied. Plex is refreshing metadata."),
                  )
                }
                onWriteReview={writeReview}
              />
            ) : (
              discoverTitle && (
                <>
                  <Alert severity="info" sx={{ mb: 2 }}>
                    Not available on this Plex server.
                  </Alert>
                  <HeroWatchlistButton item={discoverTitle} />
                </>
              )
            )
          }
        />

        {data && (
          <Box
            sx={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "flex-start",
              width: "100%",
              px: DETAILS_GUTTER,
              mt: 1,
            }}
          >
            <TitleDetailsNavigation
              tab={tab}
              type={data?.type}
              onChange={setTab}
              episodes={episodeBrowser}
            />

            <Divider sx={{ mb: 2, width: "100%" }} />

            <Box
              role="tabpanel"
              id={`title-panel-${tab}`}
              aria-labelledby={`title-tab-${tab}`}
              sx={{ width: "100%" }}
            >
              {tab === "overview" && data && (
                <TitleOverview
                  data={data}
                  trailer={primaryTrailer}
                  onShowDetails={() => setTab("details")}
                  onShowReviews={() => setTab("reviews")}
                />
              )}
              {tab === "episodes" && data?.type === "show" && (
                <TitleEpisodes
                  key={episodeBrowser.identity}
                  browser={episodeBrowser}
                />
              )}
              {tab === "details" && data && (
                <TitleDetails
                  data={data}
                  extras={remainingExtras}
                  loadingExtras={extrasLoading}
                />
              )}
              {tab === "reviews" && (
                <TitleReviews data={data} onWriteReview={writeReview} />
              )}
              {tab === "media" && data && <TitleMedia data={data} />}
            </Box>
          </Box>
        )}

        {data && reviewTarget === reviewIdentity && (
          <TitleReviewEditor
            key={reviewIdentity}
            item={data}
            onClose={() => setReviewTarget(null)}
          />
        )}
        <Snackbar
          open={Boolean(notice)}
          autoHideDuration={4000}
          onClose={() => setNotice(null)}
          message={notice}
        />
      </Box>
    </AppDialog>
  );
}

export default TitleDetailsScreen;
