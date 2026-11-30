import { useCallback, useEffect, useMemo, useState } from "react";
import { Stack, TextField, InputAdornment, Typography } from "@mui/material";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import { io } from "socket.io-client";
import { useSnackbar } from "notistack";

import { getClips, getToken, getFreeToken, deleteClip, API_BASE } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import Composer from "./Composer.jsx";
import Clips from "./Clips.jsx";

export default function Frame({ access, limits }) {
  const { logout } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const [clips, setClips] = useState(null); // null = loading
  const [query, setQuery] = useState("");
  const [, setTick] = useState(0); // re-render relative times

  const refresh = useCallback(async () => {
    try {
      setClips(await getClips(access));
    } catch (err) {
      if (err?.response?.status === 401) logout();
      else setClips((c) => c ?? []);
    }
  }, [access, logout]);

  useEffect(() => {
    refresh();

    const socket = io(API_BASE || undefined, {
      auth: { token: getToken(), freeToken: getFreeToken() },
      transports: ["websocket"],
    });
    socket.on("update", refresh);

    // File links are signed for a few hours: refresh when coming back to the tab.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);

    return () => {
      socket.close();
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [refresh]);

  const handleDelete = async (id) => {
    try {
      await deleteClip(id);
      setClips((cs) => (cs || []).filter((c) => c.id !== id));
      enqueueSnackbar("Clip supprimé", { variant: "info" });
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || "Suppression impossible", { variant: "error" });
    }
  };

  const filtered = useMemo(() => {
    if (!clips) return null;
    const q = query.trim().toLowerCase();
    if (!q) return clips;
    return clips.filter(
      (c) => c.content.toLowerCase().includes(q) || (c.file?.name || "").toLowerCase().includes(q)
    );
  }, [clips, query]);

  return (
    <Stack spacing={3}>
      <Composer isPrivate={access === "private"} limits={limits} onCreated={refresh} />

      {clips?.length > 0 && (
        <Stack direction="row" spacing={2} alignItems="center">
          <TextField
            size="small"
            placeholder="Rechercher…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ flexGrow: 1, "& .MuiOutlinedInput-root": { borderRadius: 3 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon fontSize="small" sx={{ color: "text.secondary" }} />
                </InputAdornment>
              ),
            }}
          />
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
            {filtered.length === clips.length
              ? `${clips.length} clip${clips.length > 1 ? "s" : ""}`
              : `${filtered.length} / ${clips.length}`}
          </Typography>
        </Stack>
      )}

      <Clips clips={filtered} searching={!!query.trim()} onDelete={handleDelete} />
    </Stack>
  );
}
