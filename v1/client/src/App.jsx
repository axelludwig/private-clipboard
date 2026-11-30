import { useState } from "react";
import {
  AppBar,
  Toolbar,
  Typography,
  Button,
  Tabs,
  Tab,
  Container,
  Box,
} from "@mui/material";
import LogoutIcon from "@mui/icons-material/Logout";

import { useAuth } from "./context/AuthContext.jsx";
import Login from "./components/Login.jsx";
import Frame from "./components/Frame.jsx";

export default function App() {
  const { isAuthenticated, logout } = useAuth();
  const [tab, setTab] = useState("public"); // "public" | "private"

  if (!isAuthenticated) return <Login />;

  return (
    <Box sx={{ minHeight: "100%" }}>
      <AppBar position="sticky" color="default" elevation={0} sx={{ bgcolor: "#1a1a1a" }}>
        <Toolbar sx={{ gap: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 700, flexGrow: 1 }}>
            Private&nbsp;Clipboard
          </Typography>
          <Button color="inherit" startIcon={<LogoutIcon />} onClick={logout}>
            Logout
          </Button>
        </Toolbar>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="fullWidth"
          textColor="primary"
          indicatorColor="primary"
        >
          <Tab value="public" label="Public" />
          <Tab value="private" label="Private" />
        </Tabs>
      </AppBar>

      <Container maxWidth="sm" sx={{ py: 3 }}>
        {/* key forces a clean remount (and socket reconnect) when switching tabs */}
        <Frame key={tab} access={tab} />
      </Container>
    </Box>
  );
}
