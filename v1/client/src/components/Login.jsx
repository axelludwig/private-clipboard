import { useState } from "react";
import {
  Box,
  Paper,
  TextField,
  Button,
  Typography,
  Stack,
  InputAdornment,
  IconButton,
  CircularProgress,
} from "@mui/material";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRoundedIcon from "@mui/icons-material/VisibilityOffRounded";
import { useSnackbar } from "notistack";

import { useAuth } from "../context/AuthContext.jsx";
import Logo from "./Logo.jsx";

export default function Login() {
  const { login } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    try {
      await login(password);
    } catch (err) {
      const status = err?.response?.status;
      const msg =
        status === 401
          ? "Mot de passe incorrect"
          : status === 429
            ? "Trop d'essais, réessaie dans une minute"
            : "Connexion impossible";
      enqueueSnackbar(msg, { variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        p: 2,
        background: (t) =>
          `radial-gradient(900px 500px at 50% -10%, ${
            t.palette.mode === "dark" ? "rgba(108,92,255,0.18)" : "rgba(108,92,255,0.12)"
          }, transparent 70%)`,
      }}
    >
      <Paper sx={{ p: { xs: 3, sm: 4 }, width: "100%", maxWidth: 380 }}>
        <Stack spacing={3} component="form" onSubmit={submit}>
          <Stack spacing={1.5} alignItems="center" textAlign="center">
            <Logo size={48} />
            <Box>
              <Typography variant="h6" fontWeight={700} letterSpacing="-0.01em">
                Private Clipboard
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Textes, images et fichiers d'un appareil à l'autre
              </Typography>
            </Box>
          </Stack>
          <TextField
            label="Mot de passe"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            autoComplete="current-password"
            fullWidth
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShow((s) => !s)}
                    edge="end"
                    aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                  >
                    {show ? <VisibilityOffRoundedIcon /> : <VisibilityRoundedIcon />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />
          <Button type="submit" variant="contained" size="large" disabled={loading} fullWidth>
            {loading ? <CircularProgress size={22} color="inherit" /> : "Se connecter"}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
