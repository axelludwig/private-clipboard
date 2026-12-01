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
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import { useSnackbar } from "notistack";

import { createClip } from "../api/client.js";
import { formatSize, dayjs } from "../utils.jsx";
import FileBadge from "./FileBadge.jsx";

const PREVIEWABLE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/;
const MAX_FILES = 50;

// Screenshots pasted from the clipboard are all called "image.png": give them a dated name.
function renamePasted(f, index) {
  if (!/^image\.(png|jpe?g|gif|webp)$/i.test(f.name || "")) return f;
  const ext = f.name.split(".").pop().toLowerCase();
  const suffix = index ? ` (${index + 1})` : "";
  return new File([f], `Capture ${dayjs().format("YYYY-MM-DD HH.mm.ss")}${suffix}.${ext}`, {
    type: f.type,
  });
}

// Intrinsic size of an image or video, read locally before upload so the clip
// can reserve its exact space later. Never blocks the upload (5 s max).
function readMediaSize(file) {
  const type = file.type || "";
  const isVideo = type.startsWith("video/");
  if (!isVideo && !type.startsWith("image/")) return Promise.resolve({});
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    let settled = false;
    const done = (w, h) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(w > 0 && h > 0 ? { width: w, height: h } : {});
    };
    setTimeout(() => done(0, 0), 5000);
    if (isVideo) {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight);
      v.onerror = () => done(0, 0);
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () => done(img.naturalWidth, img.naturalHeight);
      img.onerror = () => done(0, 0);
      img.src = url;
    }
  });
}

let nextId = 1;

// One batch id per submit: every clip created by the same "Envoi" (multi-select,
// drag & drop or a single Ctrl+V paste) shares it, so the list can group them.
function newBatchId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function AttachmentRow({ item, onRemove, disabled }) {
  const { file, preview, status, progress, error } = item;
  return (
    <Stack
      direction="row"
      spacing={1.5}
      alignItems="center"
      sx={{
        p: 1,
        pr: 0.5,
        borderRadius: 3,
        bgcolor: (t) =>
          status === "error" ? alpha(t.palette.error.main, 0.08) : alpha(t.palette.text.primary, 0.04),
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
        <Typography variant="body2" fontWeight={600} noWrap title={file.name}>
          {file.name || "fichier"}
        </Typography>
        {status === "uploading" ? (
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
            <LinearProgress
              variant={progress >= 100 ? "indeterminate" : "determinate"}
              value={progress}
              sx={{ flexGrow: 1, height: 4, borderRadius: 2 }}
            />
            <Typography variant="caption" color="text.secondary" sx={{ minWidth: 34, textAlign: "right" }}>
              {progress >= 100 ? "…" : `${progress} %`}
            </Typography>
          </Stack>
        ) : (
          <Typography variant="caption" color={status === "error" ? "error.main" : "text.secondary"}>
            {status === "error" ? error : formatSize(file.size)}
          </Typography>
        )}
      </Box>
      {status === "done" ? (
        <CheckCircleRoundedIcon color="success" sx={{ mx: 0.75 }} />
      ) : status === "error" && disabled ? (
        <ErrorRoundedIcon color="error" sx={{ mx: 0.75 }} />
      ) : (
        <Tooltip title="Retirer">
          <span>
            <IconButton size="small" onClick={() => onRemove(item.id)} disabled={disabled}>
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      )}
    </Stack>
  );
}

export default function Composer({ isPrivate, limits, onCreated }) {
  const { enqueueSnackbar } = useSnackbar();
  const inputRef = useRef(null);
  const textRef = useRef(null);
  const itemsRef = useRef([]);

  const [content, setContent] = useState("");
  const [items, setItems] = useState([]); // {id, file, preview, status, progress, error}
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const maxBytes = limits ? limits.maxBytes : 200 * 1024 * 1024;
  const toNextcloud = limits?.storage === "nextcloud";

  itemsRef.current = items;
  // Revoke previews when the composer goes away.
  useEffect(
    () => () => itemsRef.current.forEach((it) => it.preview && URL.revokeObjectURL(it.preview)),
    []
  );

  const update = (id, patch) =>
    setItems((list) => list.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const attach = useCallback(
    (fileList) => {
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return;
      const tooBig = maxBytes ? files.filter((f) => f.size > maxBytes) : [];
      const ok = files.filter((f) => !tooBig.includes(f));
      if (tooBig.length) {
        enqueueSnackbar(
          `${tooBig.length === 1 ? `« ${tooBig[0].name} » est trop gros` : `${tooBig.length} fichiers trop gros`} (${formatSize(maxBytes)} max, sans limite en mode libre)`,
          { variant: "warning" }
        );
      }
      setItems((list) => {
        const room = Math.max(0, MAX_FILES - list.length);
        if (ok.length > room) {
          enqueueSnackbar(`${MAX_FILES} fichiers au plus par envoi`, { variant: "warning" });
        }
        return [
          ...list,
          ...ok.slice(0, room).map((file) => ({
            id: nextId++,
            file,
            preview: PREVIEWABLE.test(file.type) ? URL.createObjectURL(file) : null,
            status: "pending",
            progress: 0,
            error: null,
          })),
        ];
      });
    },
    [enqueueSnackbar, maxBytes]
  );

  const remove = useCallback((id) => {
    setItems((list) => {
      const it = list.find((x) => x.id === id);
      if (it?.preview) URL.revokeObjectURL(it.preview);
      return list.filter((x) => x.id !== id);
    });
  }, []);

  const clearAll = () => {
    items.forEach((it) => it.preview && URL.revokeObjectURL(it.preview));
    setItems([]);
  };

  // Ctrl+V anywhere: files become attachments, text goes into the box.
  useEffect(() => {
    const onPaste = (e) => {
      const files = Array.from(e.clipboardData?.files || []);
      if (files.length) {
        e.preventDefault();
        attach(files.map(renamePasted));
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
      attach(e.dataTransfer.files);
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
    const queue = items.filter((it) => it.status !== "done");
    if (!content.trim() && !queue.length) {
      enqueueSnackbar("Ajoute un texte ou un fichier", { variant: "warning" });
      return;
    }
    setBusy(true);
    const batch = newBatchId();
    try {
      if (!queue.length) {
        try {
          await createClip({ content, isPrivate, batch });
          setContent("");
          enqueueSnackbar("Clip ajouté", { variant: "success" });
        } catch (err) {
          enqueueSnackbar(err?.response?.data?.error || "Impossible d'ajouter le clip", {
            variant: "error",
          });
        }
        return;
      }

      // One clip per file, one at a time; the text goes with the first one sent.
      let text = content;
      let sent = 0;
      let failed = 0;
      for (const it of queue) {
        update(it.id, { status: "uploading", progress: 0, error: null });
        try {
          const size = await readMediaSize(it.file);
          await createClip({ content: text, isPrivate, file: it.file, ...size, batch }, (p) =>
            update(it.id, { progress: p })
          );
          update(it.id, { status: "done", progress: 100 });
          if (text) {
            text = "";
            setContent("");
          }
          sent += 1;
          onCreated?.();
        } catch (err) {
          failed += 1;
          const status = err?.response?.status;
          update(it.id, {
            status: "error",
            error:
              err?.response?.data?.error ||
              (status === 413 ? "Fichier trop gros" : "Échec de l'envoi"),
          });
          // Quota reached: stop here, the remaining files stay in the list.
          if (status === 429) {
            failed += queue.length - sent - failed;
            break;
          }
        }
      }

      // Keep only the failed ones, so they can be retried.
      setItems((list) => {
        list.filter((x) => x.status === "done" && x.preview).forEach((x) => URL.revokeObjectURL(x.preview));
        return list.filter((x) => x.status !== "done");
      });
      if (!failed) {
        enqueueSnackbar(sent > 1 ? `${sent} fichiers ajoutés` : "Clip ajouté", { variant: "success" });
      } else {
        enqueueSnackbar(
          `${failed} envoi${failed > 1 ? "s" : ""} en échec${sent ? `, ${sent} réussi${sent > 1 ? "s" : ""}` : ""} : clique sur Envoyer pour réessayer`,
          { variant: "error" }
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  const pending = items.filter((it) => it.status !== "done");
  const totalSize = pending.reduce((s, it) => s + (it.file.size || 0), 0);
  const doneCount = items.filter((it) => it.status === "done").length;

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
          placeholder={`Nouveau clip ${isPrivate ? "privé" : "public"}… colle un texte, des images ou des fichiers`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={onKeyDown}
          sx={{ fontSize: 15, lineHeight: 1.6, px: 0.5 }}
        />

        {items.length > 0 && (
          <Box sx={{ mt: 1.5 }}>
            {items.length > 1 && (
              <Stack direction="row" alignItems="center" sx={{ mb: 1, px: 0.5 }}>
                <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
                  {busy
                    ? `Envoi ${Math.min(doneCount + 1, items.length)} / ${items.length}${toNextcloud ? " vers Nextcloud" : ""}…`
                    : `${items.length} fichiers · ${formatSize(totalSize)} · un clip par fichier`}
                </Typography>
                {!busy && (
                  <Button size="small" color="inherit" onClick={clearAll} sx={{ color: "text.secondary" }}>
                    Tout retirer
                  </Button>
                )}
              </Stack>
            )}
            <Stack spacing={0.75} sx={{ maxHeight: 320, overflowY: "auto" }}>
              {items.map((it) => (
                <AttachmentRow key={it.id} item={it} onRemove={remove} disabled={busy} />
              ))}
            </Stack>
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
            Joindre des fichiers
            <input
              ref={inputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                attach(e.target.files);
                e.target.value = "";
              }}
            />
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
            {pending.length > 1 ? `Envoyer (${pending.length})` : "Envoyer"}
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
            <Typography fontWeight={700}>Dépose les fichiers ici</Typography>
          </Stack>
        </Box>
      )}
    </>
  );
}
