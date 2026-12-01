import { useEffect, useState } from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Tooltip,
  ToggleButton,
  ToggleButtonGroup,
  Box,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import LightModeRoundedIcon from "@mui/icons-material/LightModeRounded";
import DarkModeRoundedIcon from "@mui/icons-material/DarkModeRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import AllInclusiveRoundedIcon from "@mui/icons-material/AllInclusiveRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";

import { useColorMode } from "./context/ColorMode.jsx";
import { getLimits } from "./api/client.js";
import Frame from "./components/Frame.jsx";
import Logo from "./components/Logo.jsx";
import Settings from "./components/Settings.jsx";

const TAB_KEY = "pc_tab";

// Thin strip along one edge of the content: click to switch to the other view.
// Only rendered for the owner. The chevron shows on hover (always on touch).
function SwitchZone({ side, onClick }) {
  const Icon = side === "right" ? ChevronRightRoundedIcon : ChevronLeftRoundedIcon;
  const label = side === "right" ? "Voir les clips privés" : "Voir les clips publics";
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      sx={{
        position: "absolute",
        top: 0,
        bottom: 0,
        [side]: { xs: -16, sm: -28 },
        width: { xs: 32, sm: 56 },
        zIndex: 1,
        display: "block",
        p: 0,
        border: 0,
        bgcolor: "transparent",
        cursor: "pointer",
        color: "text.secondary",
        "&:hover": { bgcolor: (t) => alpha(t.palette.text.primary, 0.04) },
        "& .zone-chevron": { opacity: 0.45, transition: "opacity .15s" },
        "&:hover .zone-chevron, &:focus-visible .zone-chevron": { opacity: 1 },
        "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", borderRadius: 2 },
      }}
    >
      {/* sticky: stays at the middle of the window while the page scrolls */}
      <Icon
        className="zone-chevron"
        sx={{ display: "block", mx: "auto", fontSize: 32, position: "sticky", top: "calc(50vh - 16px)" }}
      />
    </Box>
  );
}

export default function App() {
  const { mode, toggle } = useColorMode();
  const [tab, setTab] = useState(() => {
    try {
      return localStorage.getItem(TAB_KEY) === "private" ? "private" : "public";
    } catch {
      return "public";
    }
  });

  const [limits, setLimits] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    getLimits()
      .then(setLimits)
      .catch(() => setLimits(null));
  }, []);

  // The private tab only exists with the owner token (set in the settings).
  const owner = !!limits?.owner;
  const shownTab = owner ? tab : "public";

  const changeTab = (_, value) => {
    if (!value) return;
    setTab(value);
    try {
      localStorage.setItem(TAB_KEY, value);
    } catch {
      /* ignore */
    }
  };

  return (
    <Box sx={{ minHeight: "100vh" }}>
      <AppBar
        position="sticky"
        color="transparent"
        sx={{
          border: 0,
          borderBottom: 1,
          borderColor: "divider",
          backdropFilter: "saturate(180%) blur(14px)",
          bgcolor: (t) => alpha(t.palette.background.default, 0.78),
        }}
      >
        <Toolbar sx={{ gap: 1.5, width: "100%", maxWidth: 780, mx: "auto", px: { xs: 2, sm: 3 } }}>
          <Logo />
          <Typography
            variant="subtitle1"
            sx={{ fontWeight: 700, letterSpacing: "-0.01em", display: { xs: "none", sm: "block" } }}
          >
            Private Clipboard
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          {owner && (
            <ToggleButtonGroup size="small" exclusive value={shownTab} onChange={changeTab}>
              <ToggleButton value="public">
                <PublicRoundedIcon sx={{ fontSize: 18, mr: 0.75 }} />
                Public
              </ToggleButton>
              <ToggleButton value="private">
                <LockRoundedIcon sx={{ fontSize: 18, mr: 0.75 }} />
                Privé
              </ToggleButton>
            </ToggleButtonGroup>
          )}
          <Tooltip title={owner ? "Réglages · token actif" : "Réglages"}>
            <IconButton
              onClick={() => setSettingsOpen(true)}
              size="small"
              sx={{ color: limits?.freeMode ? "primary.main" : "text.secondary" }}
            >
              {limits?.freeMode ? <AllInclusiveRoundedIcon /> : <SettingsRoundedIcon />}
            </IconButton>
          </Tooltip>
          <Tooltip title={mode === "dark" ? "Thème clair" : "Thème sombre"}>
            <IconButton onClick={toggle} size="small" sx={{ color: "text.secondary" }}>
              {mode === "dark" ? <LightModeRoundedIcon /> : <DarkModeRoundedIcon />}
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Box sx={{ position: "relative", maxWidth: 780, mx: "auto", px: { xs: 2, sm: 3 }, py: { xs: 2.5, sm: 4 } }}>
        {/* key: clean remount (and socket reconnect) when switching tabs or token */}
        {limits && <Frame key={`${shownTab}-${owner}`} access={shownTab} limits={limits} />}

        {/* Owner only: edge zone to switch view. Public -> right edge (goes to private),
            private -> left edge (goes back to public). */}
        {owner && (
          <SwitchZone
            side={shownTab === "public" ? "right" : "left"}
            onClick={() => changeTab(null, shownTab === "public" ? "private" : "public")}
          />
        )}
      </Box>

      <Settings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        limits={limits}
        onLimits={setLimits}
      />
    </Box>
  );
}
