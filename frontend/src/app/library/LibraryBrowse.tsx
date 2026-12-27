import { NavigationSelect as Select } from "shared/ui/NavigationWidgets";
import React from "react";
import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  MenuItem,
  Skeleton,
} from "@mui/material";
import { AnimatePresence } from "motion/react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { WatchlistView } from "features/watchlist/routes";
import { MediaListsView } from "features/media-lists/routes";
import { BrowseRecommendations, BrowseLibrary } from "features/library/public";
import { libraryViewTo } from "shared/lib/navigation";
import { PAGE_GUTTER } from "shared/ui/layout";
import { NotFoundState } from "shared/ui/NotFoundState";
import {
  libraryViews,
  useLibraries,
  type LibraryView,
} from "entities/library/model";

const views = [
  { id: "recommendations", label: "Recommended" },
  { id: "browse", label: "Browse" },
  { id: "photos", label: "All photos" },
  { id: "watchlist", label: "Watchlist" },
  { id: "collections", label: "Collections" },
  { id: "playlists", label: "Playlists" },
] as const;
type BrowsePages = LibraryView;

function BrowsePageSelector({
  page,
  setPage,
  availableViews,
  photoLibrary,
}: {
  page: BrowsePages;
  setPage: (page: BrowsePages) => void;
  availableViews: readonly LibraryView[];
  photoLibrary: boolean;
}) {
  const location = useLocation();
  const visibleViews = views
    .filter((view) => availableViews.includes(view.id))
    .map((view) => ({
      ...view,
      label: photoLibrary && view.id === "playlists" ? "My albums" : view.label,
    }));
  return (
    <>
      <Select
        value={page}
        onChange={(event) => setPage(event.target.value as BrowsePages)}
        size="small"
        inputProps={{ "aria-label": "Library view" }}
        sx={{
          display: { xs: "flex", xl: "none" },
          width: 118,
          flexShrink: 0,
          "& .MuiSelect-select": {
            px: 1,
            pr: "28px !important",
            fontSize: "0.8rem",
            fontWeight: 700,
          },
        }}
      >
        {visibleViews.map((view) => (
          <MenuItem key={view.id} value={view.id}>
            {view.label}
          </MenuItem>
        ))}
      </Select>
      <ButtonGroup
        variant="outlined"
        sx={{
          display: { xs: "none", xl: "inline-flex" },
          "& .MuiButton-root": {
            minWidth: 100,
            borderColor: "rgba(255,255,255,0.22)",
            color: "text.secondary",
            fontWeight: 700,
            textTransform: "uppercase",
          },
          "& .MuiButton-contained": {
            backgroundColor: "primary.main",
            color: "primary.contrastText",
            borderColor: "primary.main",
            boxShadow: "none",
          },
          "& .MuiButton-contained:hover": {
            backgroundColor: "primary.light",
            borderColor: "primary.light",
          },
          "& .MuiButton-outlined:hover": {
            borderColor: "rgba(255,255,255,0.48)",
            backgroundColor: "rgba(255,255,255,0.06)",
          },
        }}
      >
        {visibleViews.map((view) => (
          <Button
            key={view.id}
            component={Link}
            to={libraryViewTo(location, view.id)}
            variant={page === view.id ? "contained" : "outlined"}
            aria-pressed={page === view.id}
            onClick={() => {
              if (view.id === "recommendations" || view.id === "browse")
                localStorage.setItem("browsePage", view.id);
            }}
          >
            {view.label}
          </Button>
        ))}
      </ButtonGroup>
    </>
  );
}

function LibraryBrowse() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { libraryID } = useParams<{ libraryID: string }>();
  const libraries = useLibraries();
  const library = libraries.data?.find((entry) => entry.key === libraryID);
  const availableViews = libraryViews(library?.type);
  const requestedPage = searchParams.get("view");
  const storedPage = localStorage.getItem("browsePage");
  const page =
    availableViews.find((view) => view === requestedPage) ||
    availableViews.find((view) => view === storedPage) ||
    availableViews[0];
  const setPage = (nextPage: BrowsePages) => {
    if (nextPage === "recommendations" || nextPage === "browse")
      localStorage.setItem("browsePage", nextPage);
    navigate(libraryViewTo(location, nextPage));
  };
  React.useEffect(() => {
    if (
      !library ||
      !requestedPage ||
      availableViews.some((view) => view === requestedPage)
    )
      return;
    const next = new URLSearchParams(searchParams);
    next.set("view", page);
    next.delete("shelf");
    next.delete("list");
    setSearchParams(next, { replace: true });
  }, [
    availableViews,
    library,
    page,
    requestedPage,
    searchParams,
    setSearchParams,
  ]);
  const pageSelector = (
    <BrowsePageSelector
      page={page}
      setPage={setPage}
      availableViews={availableViews}
      photoLibrary={library?.type === "photo"}
    />
  );

  if (libraries.isPending)
    return (
      <Box
        role="status"
        aria-label="Loading library"
        sx={{ mt: "80px", px: PAGE_GUTTER, width: "100%" }}
      >
        <Skeleton
          variant="rounded"
          sx={{ width: "min(480px, 100%)", height: 40, mb: 3 }}
        />
        <Skeleton variant="rounded" sx={{ height: "min(55vh, 480px)" }} />
      </Box>
    );
  if (libraries.isError && !library)
    return (
      <Alert
        sx={{ mt: 10 }}
        severity="error"
        action={<Button onClick={() => void libraries.refetch()}>Retry</Button>}
      >
        {libraries.error.message}
      </Alert>
    );

  if (!library)
    return (
      <Box sx={{ pt: "88px", px: PAGE_GUTTER, width: "100%" }}>
        <NotFoundState
          title="Library unavailable"
          description="This library is no longer available on this server or to the active profile."
        />
      </Box>
    );

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        justifyContent: "flex-start",
        width: "100%",
      }}
    >
      <AnimatePresence mode="wait">
        {page === "recommendations" && (
          <BrowseRecommendations pageNavigation={pageSelector} />
        )}
        {(page === "browse" || page === "photos") && (
          <BrowseLibrary
            pageNavigation={pageSelector}
            allPhotos={page === "photos"}
          />
        )}
        {(page === "collections" || page === "playlists") && (
          <MediaListsView
            key={page}
            kind={page === "collections" ? "collection" : "playlist"}
            libraryID={libraryID}
            playlistType={
              library?.type === "artist"
                ? "audio"
                : library?.type === "photo"
                  ? "photo"
                  : "video"
            }
            pageNavigation={pageSelector}
          />
        )}
        {page === "watchlist" && (
          <WatchlistView libraryID={libraryID} pageNavigation={pageSelector} />
        )}
      </AnimatePresence>
    </Box>
  );
}

export default LibraryBrowse;
