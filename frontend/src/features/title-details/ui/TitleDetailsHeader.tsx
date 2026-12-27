import { Box, Collapse, Typography } from "@mui/material";
import { CheckCircleRounded } from "@mui/icons-material";
import { alpha } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  getResponsiveTranscodeImageProps,
  DETAIL_POSTER_IMAGE_WIDTHS,
  HERO_IMAGE_WIDTHS,
  isMediaWatched,
  type MediaMetadata,
} from "entities/media/model";
import { durationToText } from "shared/lib/duration";
import { libraryBrowseTo } from "shared/lib/navigation";
import TitleRatings from "./TitleRatings";
import ExpandableDescription from "./ExpandableDescription";

export const DETAILS_GUTTER = { xs: 2, sm: 3, md: 4 };

/** Display metadata is shared; the caller owns local or Discover actions. */
export function TitleDetailsHeader({
  data,
  actions,
  languages,
  subtitles,
}: {
  data: MediaMetadata;
  actions: ReactNode;
  languages?: string[] | null;
  subtitles?: string[] | null;
}) {
  const location = useLocation();
  const directors = (data?.Director || [])
    .map(({ tag }) => tag)
    .filter(Boolean)
    .join(", ");
  const heroArtwork = data?.art
    ? getResponsiveTranscodeImageProps(data.art, {
        widths: HERO_IMAGE_WIDTHS,
        aspectRatio: 16 / 9,
        sizes: "(max-width: 600px) 100vw, min(90vw, 110rem)",
        fallbackWidth: 1280,
      })
    : null;
  const posterPath = data?.thumb || data?.art;
  const posterArtwork = posterPath
    ? getResponsiveTranscodeImageProps(posterPath, {
        widths: DETAIL_POSTER_IMAGE_WIDTHS,
        aspectRatio: 2 / 3,
        sizes:
          "(max-width: 600px) min(64vw, 15rem), clamp(11.25rem, 22vw, 17.5rem)",
        fallbackWidth: 480,
      })
    : null;

  return (
    <Box
      component="header"
      sx={{
        width: "100%",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "flex-start",
        justifyContent: { xs: "center", sm: "flex-start" },
        gap: { xs: 3, md: 4 },
        px: DETAILS_GUTTER,
        pt: 5,
        pb: 3,
        position: "relative",
        isolation: "isolate",
      }}
    >
      {heroArtwork && (
        <Box
          component="img"
          {...heroArtwork}
          alt=""
          loading="eager"
          decoding="async"
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center top",
            filter: "brightness(0.32)",
            zIndex: -2,
          }}
        />
      )}
      <Box
        aria-hidden="true"
        sx={{
          position: "absolute",
          inset: 0,
          background: (theme) =>
            `linear-gradient(180deg, ${alpha(
              theme.palette.background.default,
              0,
            )}, ${theme.palette.background.default}, ${
              theme.palette.background.default
            })`,
          zIndex: -1,
          pointerEvents: "none",
        }}
      />
      <Box
        sx={{
          width: {
            xs: "min(64vw, 15rem)",
            sm: "clamp(11.25rem, 22vw, 17.5rem)",
          },
          flexShrink: 0,
          borderRadius: "10px",
          overflow: "hidden",
          boxShadow: (theme) =>
            `0 20px 25px -5px ${theme.palette.common.black}`,
          position: "relative",
          aspectRatio: "2/3",
          backgroundColor: "#17191e",
        }}
      >
        {posterArtwork && (
          <img
            {...posterArtwork}
            alt={data?.title || ""}
            loading="eager"
            decoding="async"
            style={{
              width: "100%",
              aspectRatio: "2/3",
              backgroundColor: "#00000088",
              objectFit: "cover",
              display: "block",
            }}
          />
        )}
      </Box>

      <Box
        sx={{
          width: "100%",
          flex: "1 1 30rem",
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: { xs: "center", sm: "flex-start" },
          justifyContent: "flex-start",
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: { xs: "center", sm: "flex-start" },
            justifyContent: "flex-start",
            width: "100%",
          }}
        >
          <Box
            sx={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: { xs: "center", sm: "flex-start" },
            }}
          >
            <Typography
              sx={{
                fontSize: { xs: "18px", sm: "24px" },
                fontWeight: "900",
                letterSpacing: "0.1em",
                color: (theme) => theme.palette.primary.main,
                textTransform: "uppercase",
              }}
            >
              {data?.type}
            </Typography>
          </Box>

          <Typography
            sx={{
              fontSize: { xs: "2rem", sm: "2.5rem" },
              fontWeight: "bold",
              mt: 0,
              mb: { xs: 1, sm: 0 },
              lineHeight: { xs: 1.2, sm: "normal" },
              textAlign: { xs: "center", sm: "left" },
              color: (theme) => theme.palette.text.primary,
            }}
          >
            {data?.title}
          </Typography>

          {directors && (
            <Typography
              sx={{
                mt: 0.25,
                fontSize: "0.8125rem",
                lineHeight: 1.3,
                color: "text.secondary",
                textAlign: { xs: "center", sm: "left" },
              }}
            >
              Directed by: {directors}
            </Typography>
          )}

          <Box
            sx={{
              width: "100%",
              display: "flex",
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: { xs: "center", sm: "flex-start" },
              mt: 1,
              mb: 1,
              gap: 1,
            }}
          >
            {data && isMediaWatched(data) && (
              <CheckCircleRounded
                sx={{
                  color: (theme) => theme.palette.primary.light,
                  fontSize: "large",
                }}
              />
            )}
            {data?.contentRating && (
              <Typography
                sx={{
                  fontSize: "medium",
                  fontWeight: "light",
                  color: (theme) => theme.palette.text.secondary,
                  border: (theme) => `1px solid ${theme.palette.divider}`,
                  borderRadius: "5px",
                  px: 1,
                  py: 0.2,
                }}
              >
                {data?.contentRating}
              </Typography>
            )}
            {data?.year && (
              <Typography
                sx={{
                  fontSize: "medium",
                  fontWeight: "light",
                  color: (theme) => theme.palette.text.secondary,
                }}
              >
                {data?.year}
              </Typography>
            )}
            {data?.duration && ["episode", "movie"].includes(data?.type) && (
              <Typography
                sx={{
                  fontSize: "medium",
                  fontWeight: "light",
                  color: (theme) => theme.palette.text.secondary,
                }}
              >
                {durationToText(data?.duration)}
              </Typography>
            )}
            {data?.type === "show" && data?.leafCount && data?.childCount && (
              <Typography
                sx={{
                  fontSize: "medium",
                  fontWeight: "light",
                  color: (theme) => theme.palette.text.secondary,
                }}
              >
                {data?.childCount > 1
                  ? `${data?.childCount} Seasons`
                  : `${data?.leafCount} Episode${
                      data?.leafCount > 1 ? "s" : ""
                    }`}
              </Typography>
            )}
          </Box>

          <TitleRatings item={data} />

          <Box
            sx={{
              width: "100%",
              mt: 2,
            }}
          >
            {actions}
          </Box>

          <Box
            sx={{
              width: "100%",
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: { xs: "center", sm: "flex-start" },
              flexWrap: "wrap",
              gap: 0.5,
              mt: 2,
            }}
          >
            <Typography sx={{ color: "text.secondary" }}>Genres: </Typography>
            {data?.Genre?.slice(0, 5).map((genre, index) => (
              <Typography
                component={
                  data.librarySectionID && genre.id !== undefined
                    ? Link
                    : "span"
                }
                to={
                  data.librarySectionID && genre.id !== undefined
                    ? libraryBrowseTo(
                        location,
                        `/library/sections/${data?.librarySectionID}/genre/${genre.id}`,
                      )
                    : undefined
                }
                key={genre.id ?? genre.tag}
                sx={{
                  color: (theme) => theme.palette.text.primary,
                  fontWeight: "medium",
                  cursor:
                    data.librarySectionID && genre.id !== undefined
                      ? "pointer"
                      : "inherit",
                  "&:hover": {
                    color: (theme) => theme.palette.primary.main,
                    textDecoration: "none",
                  },
                  transition: "all 0.2s ease",
                  textDecoration: "none",
                }}
              >
                {genre.tag}
                {index + 1 === data?.Genre?.slice(0, 5).length ? "" : ","}
              </Typography>
            ))}
          </Box>

          <Collapse in={Boolean(languages || subtitles)}>
            <Box sx={{ mt: 1 }}>
              <Box
                sx={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: { xs: "center", sm: "flex-start" },
                  flexWrap: "wrap",
                  gap: 0.5,
                }}
              >
                {languages && languages.length > 0 && (
                  <>
                    <Typography sx={{ color: "text.secondary" }}>
                      Audio:{" "}
                    </Typography>
                    {languages.slice(0, 10).map((lang, index) => (
                      <Typography
                        key={index}
                        sx={{
                          color: (theme) => theme.palette.text.primary,
                          fontWeight: "medium",
                        }}
                      >
                        {lang}
                        {index + 1 === languages.slice(0, 10).length ? "" : ","}
                      </Typography>
                    ))}
                  </>
                )}
              </Box>

              <Box
                sx={{
                  width: "100%",
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: { xs: "center", sm: "flex-start" },
                  flexWrap: "wrap",
                  gap: 0.5,
                }}
              >
                {subtitles && subtitles.length > 0 && (
                  <>
                    <Typography sx={{ color: "text.secondary" }}>
                      Subtitles:{" "}
                    </Typography>
                    {subtitles.slice(0, 10).map((lang, index) => (
                      <Typography
                        key={index}
                        sx={{
                          color: (theme) => theme.palette.text.primary,
                          fontWeight: "medium",
                        }}
                      >
                        {lang}
                        {index + 1 === subtitles.slice(0, 10).length ? "" : ","}
                      </Typography>
                    ))}
                  </>
                )}
              </Box>
            </Box>
          </Collapse>

          <Box sx={{ mt: 1.5, width: "100%", maxWidth: "75ch" }}>
            <ExpandableDescription text={data?.summary} lines={6} />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
