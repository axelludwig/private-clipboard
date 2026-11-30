import { useCallback, useEffect, useState } from "react";
import { Stack } from "@mui/material";
import { io } from "socket.io-client";

import { getClips, getToken, API_BASE } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import NewClip from "./NewClip.jsx";
import Clips from "./Clips.jsx";

export default function Frame({ access }) {
  const { logout } = useAuth();
  const [clips, setClips] = useState([]);

  const refresh = useCallback(async () => {
    try {
      const data = await getClips(access);
      setClips(data);
    } catch (err) {
      if (err?.response?.status === 401) logout();
    }
  }, [access, logout]);

  useEffect(() => {
    refresh();

    const socket = io(API_BASE || undefined, {
      auth: { token: getToken() },
      transports: ["websocket"],
    });
    socket.on("update", refresh);

    return () => {
      socket.off("update", refresh);
      socket.close();
    };
  }, [refresh]);

  const isPrivate = access === "private";

  return (
    <Stack spacing={2}>
      <NewClip isPrivate={isPrivate} onCreated={refresh} />
      <Clips clips={clips} onChanged={refresh} />
    </Stack>
  );
}
