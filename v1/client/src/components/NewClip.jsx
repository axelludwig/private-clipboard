import { useRef, useState } from "react";
import { Paper, Stack, TextField, Button, IconButton, Box, Typography } from "@mui/material";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import DeleteIcon from "@mui/icons-material/Delete";
import SendIcon from "@mui/icons-material/Send";
import { useSnackbar } from "notistack";

import { uploadImage, createClip } from "../api/client.js";

export default function NewClip({ isPrivate, onCreated }) {
  const { enqueueSnackbar } = useSnackbar();
  const fileInput = useRef(null);

  const [content, setContent] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const pickFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const clearFile = () => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const reset = () => {
    setContent("");
    clearFile();
  };

  const submit = async () => {
    if (!content.trim() && !file) {
      enqueueSnackbar("Add some text or an image first", { variant: "warning" });
      return;
    }
    setBusy(true);
    try {
      let imagesrc = null;
      if (file) imagesrc = await uploadImage(file);
      await createClip({ content, imagesrc, private: isPrivate });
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
            Image
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickFile} />
          </Button>
          {file && (
            <>
              <Typography variant="body2" noWrap sx={{ maxWidth: 160 }}>
                {file.name}
              </Typography>
              <IconButton size="small" onClick={clearFile} aria-label="remove image">
                <DeleteIcon fontSize="small" />
              </IconButton>
            </>
          )}
          <Box sx={{ flexGrow: 1 }} />
          <Button variant="contained" endIcon={<SendIcon />} onClick={submit} disabled={busy}>
            Submit
          </Button>
        </Stack>

        {preview && (
          <Box
            component="img"
            src={preview}
            alt="preview"
            sx={{ maxWidth: "100%", maxHeight: 220, borderRadius: 1, objectFit: "contain" }}
          />
        )}
      </Stack>
    </Paper>
  );
}
