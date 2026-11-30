import { useState } from "react";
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

import { useAuth } from "./context/AuthContext.jsx";
import { useColorMode } from "./context/ColorMode.jsx";
import Login from "./components/Login.jsx";
import Frame from "./components/Frame.jsx";
import Logo from "./components/Logo.jsx";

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
          <ToggleButtonGroup size="small" exclusive value={tab} onChange={changeTab}>
            <ToggleButton value="public">
              <PublicRoundedIcon sx={{ fontSize: 18, mr: 0.75 }} />
              Public
            </ToggleButton>
            <ToggleButton value="private">
              <LockRoundedIcon sx={{ fontSize: 18, mr: 0.75 }} />
              Privé
            </ToggleButton>
          </ToggleButtonGroup>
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
        {/* key: clean remount (and socket reconnect) when switching tabs */}
        <Frame key={tab} access={tab} />
      </Box>
    </Box>
  );
}
