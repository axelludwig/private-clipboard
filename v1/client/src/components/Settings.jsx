import { useEffect, useState } from "react";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  TextField,
  Stack,
  Typography,
  InputAdornment,
  IconButton,
  Alert,
  Link,
  Box,
} from "@mui/material";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffRoundedIcon from "@mui/icons-material/VisibilityOffRounded";
import AllInclusiveRoundedIcon from "@mui/icons-material/AllInclusiveRounded";
import CloudRoundedIcon from "@mui/icons-material/CloudRounded";

import { getFreeToken, setFreeToken, getLimits, resetGuestQuota } from "../api/client.js";
import { formatSize } from "../utils.jsx";

export default function Settings({ open, onClose, limits, onLimits }) {
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    if (open) {
      setToken(getFreeToken());
      setRejected(false);
      setShow(false);
    }
  }, [open]);

  const save = async (value) => {
    setBusy(true);
    const previous = getFreeToken();
    setFreeToken(value.trim());
    try {
      const l = await getLimits();
      if (value.trim() && !l.freeMode) {
        setFreeToken(previous); // keep the last working token
        setRejected(true);
        return;
      }
      onLimits(l);
      onClose();
    } catch {
      setFreeToken(previous);
      setRejected(true);
    } finally {
      setBusy(false);
    }
  };

  const limitText = limits
    ? limits.freeMode
      ? "Aucune limite (token actif)"
      : `${formatSize(limits.maxBytes)} par fichier`
    : "…";
  const g = limits?.guest;

  const resetQuota = async () => {
    setBusy(true);
    try {
      const guest = await resetGuestQuota();
      onLimits({ ...limits, guest });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 4 } }}>
      <DialogTitle sx={{ fontWeight: 700 }}>Réglages</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          <Box>
            <Typography variant="overline" color="text.secondary">
              Taille des fichiers
            </Typography>
            <Stack direction="row" spacing={1} alignItems="center">
              {limits?.freeMode && <AllInclusiveRoundedIcon fontSize="small" color="primary" />}
              <Typography fontWeight={600}>{limitText}</Typography>
            </Stack>
          </Box>

          {g && (
            <Box>
              <Typography variant="overline" color="text.secondary">
                Quota sans token
              </Typography>
              <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="space-between">
                <Typography variant="body2" color="text.secondary">
                  {limits.owner ? (
                    <>
                      Aujourd'hui : {g.totalClipsToday} clip{g.totalClipsToday > 1 ? "s" : ""} sans token,
                      depuis {g.guestIpsToday} adresse{g.guestIpsToday > 1 ? "s" : ""} ({formatSize(g.totalBytesToday)}).
                      Chacune a droit à {g.filesPerDay} fichiers et {g.clipsPerDay} textes par jour.
                    </>
                  ) : (
                    <>
                      Aujourd'hui, depuis ton adresse : <b>{Math.min(g.filesToday, g.filesPerDay)} / {g.filesPerDay}</b> fichiers
                      et <b>{Math.min(g.clipsToday, g.clipsPerDay)} / {g.clipsPerDay}</b> textes.
                    </>
                  )}{" "}
                  Remise à zéro à minuit.
                </Typography>
                {limits.owner && (
                  <Button size="small" variant="outlined" onClick={resetQuota} disabled={busy || !g.totalClipsToday} sx={{ flexShrink: 0 }}>
                    Remettre à zéro
                  </Button>
                )}
              </Stack>
            </Box>
          )}

          <Box>
            <Typography variant="overline" color="text.secondary">
              Token
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Avec le token, ce navigateur voit les clips privés et envoie des fichiers sans limite de
              taille ni quota. Il reste enregistré sur cet appareil seulement.
            </Typography>
            <TextField
              label="Token"
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setRejected(false);
              }}
              onKeyDown={(e) => e.key === "Enter" && save(token)}
              type={show ? "text" : "password"}
              autoComplete="off"
              fullWidth
              size="small"
              error={rejected}
              helperText={rejected ? "Token refusé par le serveur" : " "}
              disabled={limits && !limits.freeModeAvailable}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton size="small" edge="end" onClick={() => setShow((s) => !s)}>
                      {show ? <VisibilityOffRoundedIcon fontSize="small" /> : <VisibilityRoundedIcon fontSize="small" />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            {limits && !limits.freeModeAvailable && (
              <Alert severity="info" variant="outlined">
                Aucun token n'est configuré sur le serveur.
              </Alert>
            )}
          </Box>

          {limits?.storage === "nextcloud" && (
            <Box>
              <Typography variant="overline" color="text.secondary">
                Stockage
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center">
                <CloudRoundedIcon fontSize="small" sx={{ color: "#0082C9" }} />
                <Typography variant="body2">
                  Fichiers rangés dans Nextcloud :{" "}
                  <Link href={limits.nextcloudUrl} target="_blank" rel="noopener noreferrer">
                    Private Clipboard
                  </Link>
                </Typography>
              </Stack>
            </Box>
          )}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        {getFreeToken() && (
          <Button color="inherit" onClick={() => save("")} disabled={busy} sx={{ mr: "auto" }}>
            Retirer le token
          </Button>
        )}
        <Button onClick={onClose} color="inherit">
          Fermer
        </Button>
        <Button variant="contained" onClick={() => save(token)} disabled={busy}>
          Enregistrer
        </Button>
      </DialogActions>
    </Dialog>
  );
}
