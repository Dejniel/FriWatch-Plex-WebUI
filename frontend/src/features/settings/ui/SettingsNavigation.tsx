import {
  Box,
  ListSubheader,
  MenuItem,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { Link, useLocation, useNavigate } from "react-router-dom";

const sections = [
  {
    title: "General",
    manage: false,
    items: [
      { title: "Account", path: "/settings/account" },
      { title: "Plex Home", path: "/settings/plex-home" },
      { title: "Playback", path: "/settings/experience-playback" },
      { title: "About", path: "/settings/info" },
    ],
  },
  {
    title: "Manage",
    manage: true,
    items: [
      { title: "Plex server", path: "/settings/server" },
      { title: "Libraries", path: "/settings/manage-libraries" },
      { title: "Sharing", path: "/settings/sharing" },
      { title: "Dashboard", path: "/settings/activity" },
    ],
  },
];

/** Both presentations share routes, labels and the existing management permission. */
export function SettingsNavigation({ canManage }: { canManage: boolean }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down("md"));
  const path = pathname.replace(/\/+$/, "");
  const current = sections
    .flatMap((section) => section.items)
    .find((item) => item.path === path);
  const visible = sections.filter((section) => !section.manage || canManage);
  const selectedIsVisible = visible.some((section) =>
    section.items.some((item) => item.path === path),
  );
  if (compact)
    return (
      <TextField
        select
        fullWidth
        label="Settings section"
        value={current?.path ?? ""}
        name="settings-section"
        onChange={(event) => navigate(event.target.value)}
      >
        {!selectedIsVisible && (
          <MenuItem value={current?.path ?? ""} disabled>
            {current?.title ?? "Choose a section"}
          </MenuItem>
        )}
        {visible.flatMap((section) => [
          <ListSubheader key={section.title}>{section.title}</ListSubheader>,
          ...section.items.map((item) => (
            <MenuItem key={item.path} value={item.path}>
              {item.title}
            </MenuItem>
          )),
        ])}
      </TextField>
    );
  return (
    <Box
      component="nav"
      aria-label="Settings"
      sx={{
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        bgcolor: "#181818",
        p: 1.25,
        borderRadius: "10px",
      }}
    >
      {visible.map((section) => (
        <Box key={section.title}>
          <Typography
            sx={{ color: "text.secondary", fontSize: "1.2rem", p: 0.75 }}
          >
            {section.title}
          </Typography>
          {section.items.map((item) => (
            <Box
              component={Link}
              to={item.path}
              key={item.path}
              aria-current={path === item.path ? "page" : undefined}
              sx={{
                display: "block",
                color: path === item.path ? "primary.main" : "text.primary",
                textDecoration: "none",
                py: 0.75,
                pl: 2.25,
                pr: 0.75,
                borderRadius: 1,
                "&:hover": { bgcolor: "action.hover" },
                overflowWrap: "anywhere",
              }}
            >
              {item.title}
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
}
