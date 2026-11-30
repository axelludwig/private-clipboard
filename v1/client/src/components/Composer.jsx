import { useCallback, useEffect, useRef, useState } from "react";
import {
  Paper,
  Stack,
  InputBase,
  Button,
  IconButton,
  Box,
  Typography,
  LinearProgress,
  Tooltip,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import ArrowUpwardRoundedIcon from "@mui/icons-material/ArrowUpwardRounded";
import FileUploadRoundedIcon from "@mui/icons-material/FileUploadRounded";
import { useSnackbar } from "notistack";

import { createClip } from "../api/client.js";
import { formatSize, dayjs } from "../utils.jsx";
import FileBadge from "./FileBadge.jsx";

const PREVIEWABLE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/;

// Screenshots pasted from the clipboard are all called "image.png": give them a dated name.
function renamePasted(f) {
  if (!/^image\.(png|jpe?g|gif|webp)$/i.test(f.name || "")) return f;
  const ext = f.name.split(".").pop().toLowerCase();
  return new File([f], `Capture ${dayjs().format("YYYY-MM-DD HH.mm.ss")}.${ext}`, { type: f.type });
}

export default function Composer({ isPrivate, limits, onCreated }) {
  const { enqueueSnackbar } = useSnackbar();
  const inputRef = useRef(null);
  const textRef = useRef(null);

  const [content, setContent] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null); // null = idle
  const [dragging, setDragging] = useState(false);
  const busy = progress !== null;
  const maxBytes = limits ? limits.maxBytes : 200 * 1024 * 1024;
  const toNextcloud = limits?.storage === "nextcloud";

  const attach = useCallback(
    (f) => {
      if (!f) return;
      if (maxBytes && f.size > maxBytes) {
        enqueueSnackbar(`Fichier trop gros (${formatSize(maxBytes)} max, sans limite en mode libre)`, {
          variant: "warning",
        });
        return;
      }
      setPreview((old) => {
        if (old) URL.revokeObjectURL(old);
        return PREVIEWABLE.test(f.type) ? URL.createObjectURL(f) : null;
      });
      setFile(f);
    },
    [enqueueSnackbar, maxBytes]
  );

  const clearFile = useCallback(() => {
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }, []);

  // Ctrl+V anywhere: a file becomes the attachment, text goes into the box.
  useEffect(() => {
    const onPaste = (e) => {
      const files = e.clipboardData?.files;
      if (files && files.length) {
        e.preventDefault();
        attach(renamePasted(files[0]));
        return;
      }
      const el = document.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const text = e.clipboardData?.getData("text");
      if (text) {
        e.preventDefault();
        setContent((c) => (c ? `${c}\n${text}` : text));
        textRef.current?.focus();
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [attach]);

  // Drag & drop anywhere on the page.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
    const onEnter = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onOver = (e) => hasFiles(e) && e.preventDefault();
    const onLeave = (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      attach(e.dataTransfer.files[0]);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [attach]);

  const submit = async () => {
    if (busy) return;
    if (!content.trim() && !file) {
      enqueueSnackbar("Ajoute un texte ou un fichier", { variant: "warning" });
      return;
    }
    setProgress(0);
    try {
      await createClip({ content, isPrivate, file }, setProgress);
      setContent("");
      clearFile();
      onCreated?.();
      enqueueSnackbar("Clip ajouté", { variant: "success" });
    } catch (err) {
      enqueueSnackbar(err?.response?.data?.error || "Impossible d'ajouter le clip", {
        variant: "error",
      });
    } finally {
      setProgress(null);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <>
      <Paper
        sx={{
          p: { xs: 1.75, sm: 2 },
          transition: "border-color .15s, box-shadow .15s",
          "&:focus-within": {
            borderColor: (t) => alpha(t.palette.primary.main, 0.55),
            boxShadow: (t) => `0 0 0 4px ${alpha(t.palette.primary.main, 0.12)}`,
          },
        }}
      >
        <InputBase
          inputRef={textRef}
          multiline
          minRows={2}
          maxRows={14}
          fullWidth
          placeholder={`Nouveau clip ${isPrivate ? "privé" : "public"}… colle un texte, une image ou un fichier`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={onKeyDown}
          sx={{ fontSize: 15, lineHeight: 1.6, px: 0.5 }}
        />

        {file && (
          <Stack
            direction="row"
            spacing={1.5}
            alignItems="center"
            sx={{
              mt: 1.5,
              p: 1,
              pr: 0.5,
              borderRadius: 3,
              bgcolor: (t) => alpha(t.palette.text.primary, 0.04),
            }}
          >
            {preview ? (
              <Box
                component="img"
                src={preview}
                alt=""
                sx={{ width: 44, height: 44, borderRadius: 2.5, objectFit: "cover", flexShrink: 0 }}
              />
            ) : (
              <FileBadge name={file.name} />
            )}
            <Box sx={{ minWidth: 0, flexGrow: 1 }}>
              <Typography variant="body2" fontWeight={600} noWrap>
                {file.name || "fichier"}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {formatSize(file.size)}
              </Typography>
            </Box>
            <Tooltip title="Retirer">
              <IconButton size="small" onClick={clearFile} disabled={busy}>
                <CloseRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        )}

        {busy && file && (
          <Box sx={{ mt: 1.5 }}>
            <LinearProgress
              variant={progress >= 100 ? "indeterminate" : "determinate"}
              value={progress}
              sx={{ height: 5, borderRadius: 3 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              {progress >= 100
                ? toNextcloud
                  ? "Rangement dans Nextcloud…"
                  : "Finalisation…"
                : `Envoi… ${progress} %`}
            </Typography>
          </Box>
        )}

        <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1.5 }}>
          <Button
            component="label"
            size="small"
            startIcon={<AttachFileRoundedIcon />}
            sx={{ color: "text.secondary" }}
            disabled={busy}
          >
            Joindre un fichier
            <input ref={inputRef} type="file" hidden onChange={(e) => attach(e.target.files?.[0])} />
          </Button>
          <Box sx={{ flexGrow: 1 }} />
          <Typography
            variant="caption"
            color="text.disabled"
            sx={{ display: { xs: "none", sm: "block" } }}
          >
            Ctrl + Entrée
          </Typography>
          <Button
            variant="contained"
            onClick={submit}
            disabled={busy}
            endIcon={<ArrowUpwardRoundedIcon />}
          >
            Envoyer
          </Button>
        </Stack>
      </Paper>

      {dragging && (
        <Box
          sx={{
            position: "fixed",
            inset: 12,
            zIndex: 2000,
            pointerEvents: "none",
            display: "grid",
            placeItems: "center",
            borderRadius: 5,
            border: "2px dashed",
            borderColor: "primary.main",
            bgcolor: (t) => alpha(t.palette.primary.main, 0.1),
            backdropFilter: "blur(3px)",
          }}
        >
          <Stack alignItems="center" spacing={1} sx={{ color: "primary.main" }}>
            <FileUploadRoundedIcon sx={{ fontSize: 44 }} />
            <Typography fontWeight={700}>Dépose le fichier ici</Typography>
          </Stack>
        </Box>
      )}
    </>
  );
}
