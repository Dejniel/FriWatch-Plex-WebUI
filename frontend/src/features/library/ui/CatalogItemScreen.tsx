import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Breadcrumbs,
  Button,
  CircularProgress,
  Link as MuiLink,
  Stack,
  Typography,
} from "@mui/material";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useActiveServerScope } from "features/session/model";
import { useLibraries } from "entities/library/model";
import {
  mediaMetadataQueryOptions,
  getTranscodeImageURL,
  mediaArtworkPath,
  mediaLoadFailure,
} from "entities/media/model";
import { serverQueryClient } from "shared/api/queryClient";
import { durationToText } from "shared/lib/duration";
import { catalogItemTo } from "shared/lib/navigation";
import { MediaItemMenu } from "features/media-actions/public";
import { MusicActions, TrackList } from "features/music/public";
import { PhotoAlbumBrowse } from "./PhotoAlbumBrowse";
import { WindowLibraryCollectionGrid } from "./LibraryCollectionGrid";
import { useLibraryCardView } from "./LibraryCardViewControls";
import { musicChildrenQuery } from "../model/libraryQuery";
import { QueryErrorAlert } from "shared/ui/QueryErrorAlert";
import { CONTENT_COLUMN_WIDTH, PAGE_GUTTER } from "shared/ui/layout";
import { ContentState } from "shared/ui/ContentState";

export default function CatalogItemScreen() {
  const { libraryID = "", itemID = "" } = useParams();
  const scope = useActiveServerScope();
  const metadata = useQuery(
    mediaMetadataQueryOptions(scope, itemID),
    serverQueryClient,
  );
  const libraries = useLibraries();
  const location = useLocation();
  const navigate = useNavigate();
  const [description, setDescription] = useState(false);
  const cardView = useLibraryCardView();
  const failure = metadata.isError ? mediaLoadFailure(metadata.error) : null;
  const item =
    !failure || failure.kind === "failed" ? metadata.data : undefined;
  const sectionId = String(item?.librarySectionID ?? libraryID);
  const library = libraries.data?.find((entry) => entry.key === sectionId);
  const query = musicChildrenQuery(scope.profileKey, Number(sectionId), item);
  const count =
    item?.type === "artist"
      ? item.childCount
      : (item?.leafCount ?? item?.childCount);
  const artwork = item && mediaArtworkPath(item, "square");
  const root = `/browse/${sectionId}?view=browse`;
  const parent =
    item?.parentRatingKey &&
    catalogItemTo(location, {
      ratingKey: item.parentRatingKey,
      type: item.type === "album" ? "artist" : "photoalbum",
      librarySectionID: Number(sectionId),
    });
  if (failure && !item)
    return (
      <Box sx={{ pt: "88px", px: PAGE_GUTTER }}>
        <ContentState
          title={failure.title}
          description={failure.description}
          actions={
            <>
              <Button component={Link} to={root}>
                Back to library
              </Button>
              {failure.retryable && (
                <Button
                  onClick={() => void metadata.refetch()}
                  variant="contained"
                >
                  Retry
                </Button>
              )}
            </>
          }
        />
      </Box>
    );
  return (
    <Box
      sx={{
        mt: "80px",
        px: PAGE_GUTTER,
        pb: 3,
        width: "100%",
        maxWidth: item?.type === "album" ? CONTENT_COLUMN_WIDTH : undefined,
        mx: "auto",
      }}
    >
      <Stack direction="row" spacing={2} sx={{ alignItems: "center", mb: 3 }}>
        <Button
          onClick={() =>
            location.state?.catalogNavigation ? navigate(-1) : navigate(root)
          }
        >
          Back
        </Button>
        <Breadcrumbs sx={{ minWidth: 0 }}>
          <MuiLink component={Link} to={root} color="inherit">
            {library?.title || "Library"}
          </MuiLink>
          {parent && (
            <MuiLink component={Link} to={parent} color="inherit">
              {item?.parentTitle || "Parent"}
            </MuiLink>
          )}
          <Typography>{item?.title || "Loading…"}</Typography>
        </Breadcrumbs>
      </Stack>
      <QueryErrorAlert
        error={failure ? { message: failure.description } : null}
        hasData={Boolean(item)}
        onRetry={metadata.refetch}
      />
      {metadata.isPending ? (
        <CircularProgress />
      ) : item && ["artist", "album", "photoalbum"].includes(item.type) ? (
        <>
          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={3}
            sx={{ alignItems: { xs: "flex-start", sm: "center" }, mb: 3 }}
          >
            {artwork && (
              <Box
                component="img"
                alt=""
                src={getTranscodeImageURL(artwork, 480, 480)}
                sx={{
                  width: { xs: 140, sm: 200 },
                  height: { xs: 140, sm: 200 },
                  borderRadius: 2,
                  objectFit: "cover",
                  boxShadow: 5,
                }}
              />
            )}
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" color="text.secondary">
                {item.type === "photoalbum" ? "Photo album" : item.type}
              </Typography>
              <Typography
                variant="h3"
                sx={{
                  fontSize: { xs: "1.8rem", sm: "2.5rem" },
                  overflowWrap: "anywhere",
                }}
              >
                {item.title}
              </Typography>
              <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>
                {[
                  item.parentTitle,
                  item.year,
                  item.type === "album" && item.duration
                    ? durationToText(item.duration)
                    : null,
                  count
                    ? `${count} ${item.type === "artist" ? "albums" : item.type === "album" ? "tracks" : "items"}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Typography>
              {item.type === "photoalbum" ? (
                <MediaItemMenu item={item} />
              ) : (
                <MusicActions item={item} />
              )}
              {item.summary && (
                <Box sx={{ mt: 2, maxWidth: 800 }}>
                  <Typography
                    color="text.secondary"
                    sx={
                      !description
                        ? {
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                            overflow: "hidden",
                          }
                        : undefined
                    }
                  >
                    {item.summary}
                  </Typography>
                  <Button
                    size="small"
                    onClick={() => setDescription((value) => !value)}
                  >
                    {description ? "Show less" : "Read more"}
                  </Button>
                </Box>
              )}
            </Box>
          </Stack>
          {item.type === "album" ? (
            <TrackList query={query} album />
          ) : item.type === "photoalbum" ? (
            <PhotoAlbumBrowse
              key={itemID}
              libraryID={sectionId}
              parentId={itemID}
              cardView={cardView}
            />
          ) : (
            <WindowLibraryCollectionGrid
              query={query}
              layout="square"
              cardSize={cardView.size}
              emptyMessage="This artist has no albums."
            />
          )}
        </>
      ) : (
        <Alert severity="info">
          This item is not a browsable album or artist.
        </Alert>
      )}
    </Box>
  );
}
