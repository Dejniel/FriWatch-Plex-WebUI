import { mediaLoadFailure, type MediaMetadata } from "entities/media/model";
import { Box, Button, CircularProgress, Grid, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ActionableMediaCard } from "features/media-actions/public";
import { useInView } from "react-intersection-observer";
import type { LibrarySort } from "@friwatch/contracts";
import LibrarySortDropDown, {
  normalizeLibrarySort,
  sortMetadata,
} from "./LibrarySortDropDown";
import { AppDialog } from "shared/ui";
import { useQuery } from "@tanstack/react-query";
import { useActiveServerScope } from "features/session/model";
import { serverQueryClient } from "shared/api/queryClient";
import { libraryDirectoryQueryOptions } from "../model/libraryDirectories";
import { readLibraryBrowseLocation } from "../model/libraryBrowseLocation";
import { ContentState } from "shared/ui/ContentState";
import { QueryErrorAlert } from "shared/ui/QueryErrorAlert";

function LibraryScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [sortBy, setSortBy] = useState<LibrarySort>(
    normalizeLibrarySort(localStorage.getItem("sortBy")),
  );

  const {
    key: bkey,
    props: browseProps,
    invalid,
  } = useMemo(() => readLibraryBrowseLocation(searchParams), [searchParams]);

  const scope = useActiveServerScope();
  const directory = useQuery(
    {
      ...libraryDirectoryQueryOptions(scope, bkey ?? "", browseProps),
      enabled: Boolean(
        scope.serverId &&
          scope.profileKey &&
          bkey &&
          !invalid &&
          bkey !== "/plextv/watchlist",
      ),
    },
    serverQueryClient,
  );
  const failure = invalid
    ? {
        kind: "invalid" as const,
        title: "Invalid address",
        description:
          "This browse link contains an invalid path or filters. Close it and open the list again.",
        retryable: false,
      }
    : directory.isError
      ? mediaLoadFailure(directory.error)
      : null;
  const library =
    !failure || failure.kind === "failed" ? directory.data : undefined;
  const loading = directory.isPending;

  const close = () => {
    const next = new URLSearchParams(searchParams);
    next.delete("bkey");
    next.delete("bprops");
    setSearchParams(next);
  };

  useEffect(() => {
    if (!searchParams.has("bkey")) return;
    if (!searchParams.has("mid") && !searchParams.has("pguid")) return;

    const next = new URLSearchParams(searchParams);
    next.delete("mid");
    next.delete("pguid");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (bkey === "/plextv/watchlist") navigate("/watchlist", { replace: true });
    setSortBy(normalizeLibrarySort(localStorage.getItem("sortBy")));
  }, [bkey, navigate]);

  if (bkey !== null && bkey !== "/plextv/watchlist")
    return (
      <AppDialog
        open
        onClose={close}
        title={
          <Box
            component="span"
            sx={{
              width: "100%",
              minWidth: 0,
              display: "flex",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Box
              component="span"
              sx={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {library?.title1 || "Browse"}
              {library?.title2 && ` - ${library.title2}`}
            </Box>
            {library && (
              <Box component="span" sx={{ ml: "auto", flexShrink: 0 }}>
                <LibrarySortDropDown sortHook={[sortBy, setSortBy]} />
              </Box>
            )}
          </Box>
        }
        contentSx={{ pb: (library?.Metadata?.length ?? 0) > 10 ? 6 : 3 }}
      >
        {failure && !library ? (
          <ContentState
            heading="h2"
            title={failure.title}
            description={failure.description}
            actions={
              <>
                <Button onClick={close}>Close</Button>
                {failure.retryable && (
                  <Button
                    variant="contained"
                    onClick={() => void directory.refetch()}
                  >
                    Retry
                  </Button>
                )}
              </>
            }
          />
        ) : loading ? (
          <Box
            sx={{
              minHeight: 240,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CircularProgress aria-label="Loading browse results" />
          </Box>
        ) : (
          <>
            <QueryErrorAlert
              error={failure ? { message: failure.description } : null}
              hasData={Boolean(library)}
              onRetry={() => directory.refetch()}
            />
            {library?.Metadata?.length === 0 && (
              <Typography color="text.secondary" sx={{ py: 3 }}>
                No items found.
              </Typography>
            )}

            <Grid container spacing={2} sx={{ width: "100%" }}>
              {library?.Metadata &&
                sortMetadata(library.Metadata, sortBy).map((item, index) => (
                  <Grid
                    size={{ xs: 12, sm: 6, md: 4, lg: 4, xl: 3 }}
                    key={item.ratingKey}
                  >
                    <Element
                      item={item}
                      key={`${index}`}
                      plexTv={bkey.startsWith("/plextv")}
                    />
                  </Grid>
                ))}
            </Grid>
          </>
        )}
      </AppDialog>
    );

  return <></>;
}

function Element({ item, plexTv }: { item: MediaMetadata; plexTv?: boolean }) {
  const { inView, ref } = useInView({
    triggerOnce: true,
    rootMargin: "800px 0px",
  });

  return (
    <div ref={ref}>
      {inView && (
        <ActionableMediaCard
          item={item}
          PlexTvSource={plexTv}
          imageLoading="eager"
        />
      )}
      {!inView && (
        <Box style={{ width: "100%" }}>
          <Box sx={{ width: "100%", height: "auto", aspectRatio: "16/9" }} />
          <Box sx={{ width: "100%", height: "60px" }} />
        </Box>
      )}
    </div>
  );
}

export default LibraryScreen;
