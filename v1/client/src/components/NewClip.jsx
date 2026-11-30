import { useRef, useState } from "react";
import { Paper, Stack, TextField, Button, IconButton, Box, Typography } from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import DeleteIcon from "@mui/icons-material/Delete";
import SendIcon from "@mui/icons-material/Send";
import { useSnackbar } from "notistack";

import { uploadImage, createClip } from "../api/client.js";

// Read type + intrinsic dimensions of a picked file (before upload) so the
// clip can store them and the UI can reserve the right space later.
function readMediaInfo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const done = (info) => {
      URL.revokeObjectURL(url);
      resolve(info);
    };
    if (file.type.startsWith("video/")) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () =>
        done({ mediatype: "video", width: v.videoWidth || null, height: v.videoHeight || null });
      v.onerror = () => done({ mediatype: "video", width: null, height: null });
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () =>
        done({ mediatype: "image", width: img.naturalWidth || null, height: img.naturalHeight || null });
      img.onerror = () => done({ mediatype: "image", width: null, height: null });
      img.src = url;
    }
  });
}

export default function NewClip({ isPrivate, onCreated }) {
  const { enqueueSnackbar } = useSnackbar();
  const fileInput = useRef(null);

  const [content, setContent] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [media, setMedia] = useState(null); // { mediatype, width, height }
  const [busy, setBusy] = useState(false);

  const pickFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setMedia(await readMediaInfo(f));
  };

  const clearFile = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    setMedia(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const reset = () => {
    setContent("");
    clearFile();
  };

  const submit = async () => {
    if (!content.trim() && !file) {
      enqueueSnackbar("Add some text or a file first", { variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      let imagesrc = null;
      if (file) imagesrc = await uploadImage(file);
      await createClip({
        content,
        imagesrc,
        private: isPrivate,
        mediatype: media?.mediatype ?? null,
        width: media?.width ?? null,
        height: media?.height ?? null,
      });
      reset();
      onCreated?.();
      enqueueSnackbar("Clip added", { variant: "success" });
    } catch (err) {
      enqueueSnackbar("Could not add clip", { variant: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Paper sx={{ p: 2 }} elevation={1}>
      <Stack spacing={1.5}>
        <TextField
          label={`New ${isPrivate ? "private" : "public"} clip`}
          placeholder="Text content…"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          multiline
          minRows={2}
          maxRows={8}
          fullWidth
        />

        <Stack direction="row" spacing={1} alignItems="center">
          <Button variant="outlined" component="label" startIcon={<UploadFileIcon />}>
            Media
            <input
              ref={fileInput}
              type="file"
              accept="image/*,video/*"
              hidden
              onChange={pickFile}
            />
          </Button>
          {file && (
            <>
              <Typography variant="body2" noWrap sx={{ maxWidth: 160 }}>
                {file.name}
              </Typography>
              <IconButton size="small" onClick={clearFile} aria-label="remove file">
                <DeleteIcon fontSize="small" />
              </IconButton>
            </>
          )}
          <Box sx={{ flexGrow: 1 }} />
          <Button variant="contained" endIcon={<SendIcon />} onClick={submit} disabled={busy}>
            Submit
          </Button>
        </Stack>

        {preview &&
          (media?.mediatype === "video" ? (
            <Box
              component="video"
              src={preview}
              controls
              sx={{ maxWidth: "100%", maxHeight: 220, borderRadius: 1 }}
            />
          ) : (
            <Box
              component="img"
              src={preview}
              alt="preview"
              sx={{ maxWidth: "100%", maxHeight: 220, borderRadius: 1, objectFit: "contain" }}
            />
          ))}
      </Stack>
    </Paper>
  );
}
