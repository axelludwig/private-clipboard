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

import {
  getFreeToken,
  setFreeToken,
  getLimits,
  resetGuestQuota,
  listAccessTokens,
  createAccessToken,
  revokeAccessToken,
  setMembersUnlock,
} from "../api/client.js";
import { formatSize } from "../utils.jsx";

const formatDay = (t) => (t ? new Date(t).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "jamais");

export default function Settings({ open, onClose, limits, onLimits }) {
  const [token, setToken] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rejected, setRejected] = useState(false);
  // Owner only: personal tokens.
  const [tokens, setTokens] = useState(null);
  const [newLabel, setNewLabel] = useState("");
  const [created, setCreated] = useState(null);
  const [tokenError, setTokenError] = useState("");
  const [showRevoked, setShowRevoked] = useState(false);

  const loadTokens = async () => {
    try {
      setTokens(await listAccessTokens());
    } catch {
      setTokenError("Liste des jetons indisponible");
    }
  };

  useEffect(() => {
    if (open) {
      setToken(getFreeToken());
      setRejected(false);
      setShow(false);
      setCreated(null);
      setTokenError("");
      if (limits?.owner) loadTokens();
    }
  }, [open]);

  const createToken = async () => {
    setBusy(true);
    setTokenError("");
    try {
      const t = await createAccessToken(newLabel.trim());
      setCreated(t);
      setNewLabel("");
      await loadTokens();
    } catch (err) {
      setTokenError(err.response?.data?.error || "Création impossible");
    } finally {
      setBusy(false);
    }
  };

  const unlock = async (minutes) => {
    setBusy(true);
    try {
      const r = await setMembersUnlock(minutes);
      onLimits({ ...limits, membersUnlockedUntil: r.membersUnlockedUntil });
    } catch {
      setTokenError("Réglage impossible");
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (t) => {
    if (!window.confirm(`Révoquer le jeton « ${t.label} » ? La personne perdra ses droits immédiatement.`)) return;
    setBusy(true);
    try {
      await revokeAccessToken(t.id);
      await loadTokens();
    } catch {
      setTokenError("Révocation impossible");
    } finally {
      setBusy(false);
    }
  };

  const save = async (value) => {
    setBusy(true);
    const previous = getFreeToken();
    setFreeToken(value.trim());
    try {
      const l = await getLimits();
      if (value.trim() && !l.freeMode && !l.member) {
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
      : limits.maxBytes == null
        ? "Aucune limite (sans limite activé)"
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

          {limits?.member && (
            <Box>
              <Typography variant="overline" color="text.secondary">
                Jeton personnel
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Ce jeton ({limits.memberLabel}) n'a pas de quota journalier ni de volume : tu peux ajouter des clips
                et fichiers sans les limites des visiteurs sans token.{" "}
                {limits.membersUnlockedUntil
                  ? "La limite par minute est levée pour l'instant."
                  : `Il est limité à ${limits.memberCap} clips par jour (${limits.memberClipsToday} envoyé${
                      limits.memberClipsToday > 1 ? "s" : ""
                    } aujourd'hui).`}
                La taille par fichier reste la même.
              </Typography>
            </Box>
          )}

          {g && !limits.member && (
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

          {limits?.owner && (
            <Box>
              <Typography variant="overline" color="text.secondary">
                Jetons personnels
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Donne un jeton à une personne : elle n'a pas de quota d'envoi. Tu peux le révoquer à tout moment.
              </Typography>

              {tokens?.some((t) => showRevoked || !t.revokedAt) && (
                <Stack spacing={1} sx={{ mb: 1.5 }}>
                  {tokens.filter((t) => showRevoked || !t.revokedAt).map((t) => (
                    <Stack key={t.id} direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                      <Box sx={{ minWidth: 0, opacity: t.revokedAt ? 0.5 : 1 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {t.label} {t.revokedAt && "(révoqué)"}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          Créé {formatDay(t.created)} · dernier usage {formatDay(t.lastUsed)} · {t.clips} clip
                          {t.clips > 1 ? "s" : ""}
                        </Typography>
                      </Box>
                      {!t.revokedAt && (
                        <Button size="small" color="error" onClick={() => revoke(t)} disabled={busy} sx={{ flexShrink: 0 }}>
                          Révoquer
                        </Button>
                      )}
                    </Stack>
                  ))}
                </Stack>
              )}
              {tokens?.some((t) => t.revokedAt) && (
                <Button size="small" onClick={() => setShowRevoked((v) => !v)} sx={{ mb: 1.5 }}>
                  {showRevoked ? "Masquer" : "Afficher"} les jetons révoqués ({tokens.filter((t) => t.revokedAt).length})
                </Button>
              )}
              {tokens?.length === 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  Aucun jeton créé.
                </Typography>
              )}

              {created && (
                <Alert severity="success" sx={{ mb: 1.5, wordBreak: "break-all" }}>
                  Jeton « {created.label} » : <b>{created.token}</b>
                  <br />
                  Copie-le maintenant, il ne sera plus affiché.
                </Alert>
              )}

              <Box sx={{ mb: 1.5 }}>
                {limits.membersUnlockedUntil ? (
                  <Alert severity="warning" sx={{ mb: 1 }}>
                    Limite des jetons levée jusqu'à {formatDay(limits.membersUnlockedUntil)}
                  </Alert>
                ) : (
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                    Limite des jetons : {limits.memberCap} clips par jour.
                  </Typography>
                )}
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {limits.membersUnlockedUntil ? (
                    <Button size="small" variant="outlined" onClick={() => unlock(0)} disabled={busy}>
                      Remettre la limite
                    </Button>
                  ) : (
                    [30, 60, 240].map((m) => (
                      <Button key={m} size="small" variant="outlined" onClick={() => unlock(m)} disabled={busy}>
                        Sans limite {m < 60 ? `${m} min` : `${m / 60} h`}
                      </Button>
                    ))
                  )}
                </Stack>
              </Box>

              <Stack direction="row" spacing={1}>
                <TextField
                  size="small"
                  placeholder="Nom (ex. Marie)"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && newLabel.trim() && createToken()}
                  fullWidth
                />
                <Button variant="outlined" onClick={createToken} disabled={busy || !newLabel.trim()} sx={{ flexShrink: 0 }}>
                  Créer
                </Button>
              </Stack>
              {tokenError && (
                <Typography variant="caption" color="error" sx={{ display: "block", mt: 1 }}>
                  {tokenError}
                </Typography>
              )}
            </Box>
          )}

          <Box>
            <Typography variant="overline" color="text.secondary">
              Token
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              Avec un jeton (le tien ou un jeton personnel), ce navigateur envoie des clips sans quota de visiteur.
              Le jeton propriétaire voit en plus les clips privés et envoie des fichiers sans limite de taille.
              Il reste enregistré sur cet appareil seulement.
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
