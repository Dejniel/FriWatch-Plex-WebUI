import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

/** A page or dialog owns recovery actions; this view only presents its state. */
export function ContentState({
  title,
  description,
  code,
  actions,
  heading = "h1",
}: {
  title: string;
  description: string;
  code?: string;
  actions?: ReactNode;
  heading?: "h1" | "h2";
}) {
  return (
    <Box sx={{ width: "100%", py: 4, textAlign: "center" }}>
      {code && (
        <Typography
          aria-hidden
          color="primary.main"
          sx={{ fontSize: "4rem", fontWeight: 700 }}
        >
          {code}
        </Typography>
      )}
      <Typography
        component={heading}
        variant="h4"
        sx={{ overflowWrap: "anywhere" }}
      >
        {title}
      </Typography>
      <Typography
        color="text.secondary"
        sx={{ maxWidth: "55ch", mx: "auto", mt: 2 }}
      >
        {description}
      </Typography>
      {actions && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 2,
            mt: 3,
          }}
        >
          {actions}
        </Box>
      )}
    </Box>
  );
}
