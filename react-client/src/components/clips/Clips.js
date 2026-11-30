// src/components/clips/Clips.js
import React, { useEffect, useCallback } from "react";
import io from "socket.io-client";               // ✅ import par défaut
import Clip from "../clip/Clip";
import "./Clips.css";
import "bootstrap/dist/css/bootstrap.min.css";

import Divider from "../Divider/Divider";
import { httpService } from "../../services/httpService";
import { useData } from "../../services/dataContext";

const Clips = (props) => {
  const { clips, updateClips } = useData();

  const fetchClips = useCallback(() => {
    const access = props.private ? "private" : "public";
    httpService
      .getClips(access)
      .then((json) => {
        updateClips(json);
      })
      .catch((error) => {
        console.error(error);
      });
  }, [props.private, updateClips]);

  useEffect(() => {
    document.body.style.backgroundColor = "#212121";

    // ✅ connexion socket correcte (v2/v3/v4)
    const socket = io("http://localhost:8001", { transports: ["websocket"] });

    const updateHandler = () => {
      fetchClips();
    };

    // premier fetch
    fetchClips();

    socket.on("update", updateHandler);

    return () => {
      socket.off("update", updateHandler);
      socket.close();
    };
  }, [fetchClips]);

  useEffect(() => {
    console.log("Clips has been updated", clips);
  }, [clips]);

  const deleteClip = (id) => {
    httpService.deleteClip(id).then(() => {
      fetchClips();
    });
  };

  const deleteClipEvent = (id) => {
    deleteClip(id);
  };

  const domClips = (clips || []).map((c, index) => (
    <React.Fragment key={c?.id ?? `${index}-${c?.createdAt ?? "fallback"}`}>
      <Clip deleteClipEvent={deleteClipEvent} raw={c} />
      {index !== clips.length - 1 && <Divider />}
    </React.Fragment>
  ));

  return <div className="clips">{domClips}</div>;
};

export default Clips;
