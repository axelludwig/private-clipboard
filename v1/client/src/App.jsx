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
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import PublicRoundedIcon from "@mui/icons-material/PublicRounded";
import LockRoundedIcon from "@mui/icons-material/LockRounded";
import LightModeRoundedIcon from "@mui/icons-material/LightModeRounded";
import DarkModeRoundedIcon from "@mui/icons-material/DarkModeRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import AllInclusiveRoundedIcon from "@mui/icons-material/AllInclusiveRounded";

import { useAuth } from "./context/AuthContext.jsx";
import { useColorMode } from "./context/ColorMode.jsx";
import { getLimits } from "./api/client.js";
import Login from "./components/Login.jsx";
import Frame from "./components/Frame.jsx";
import Logo from "./components/Logo.jsx";
import Settings from "./components/Settings.jsx";

const TAB_KEY = "pc_tab";

export default function App() {
  const { isAuthenticated, logout } = useAuth();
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
    if (!isAuthenticated) return;
    getLimits()
      .then(setLimits)
      .catch((err) => err?.response?.status === 401 && logout());
  }, [isAuthenticated, logout]);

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

  if (!isAuthenticated) return <Login />;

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
          <Tooltip title="Se déconnecter">
            <IconButton onClick={logout} size="small" sx={{ color: "text.secondary" }}>
              <LogoutRoundedIcon />
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Box sx={{ maxWidth: 780, mx: "auto", px: { xs: 2, sm: 3 }, py: { xs: 2.5, sm: 4 } }}>
        {/* key: clean remount (and socket reconnect) when switching tabs or token */}
        {limits && <Frame key={`${shownTab}-${owner}`} access={shownTab} limits={limits} />}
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
