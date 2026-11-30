import { useEffect, useState } from "react";
import { Paper, Stack, Box, Typography, IconButton, Tooltip, Button } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import CloudRoundedIcon from "@mui/icons-material/CloudRounded";
import { useSnackbar } from "notistack";

import { fileUrl, fetchFileBlob } from "../api/client.js";
import { dayjs, formatSize, extensionOf, linkify, copyImageBlob } from "../utils.jsx";
import FileBadge from "./FileBadge.jsx";

const LONG_CHARS = 700;
const LONG_LINES = 12;

function Action({ title, children, ...props }) {
  return (
    <Tooltip title={title}>
      <IconButton size="small" sx={{ color: "text.secondary" }} {...props}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

export default function Clip({ clip, onDelete }) {
  const { enqueueSnackbar } = useSnackbar();
  const { id, content, file, time } = clip;
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!confirm) return undefined;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  const isLong = content.length > LONG_CHARS || content.split("\n").length > LONG_LINES;

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      enqueueSnackbar("Copie impossible", { variant: "error" });
    }
  };

  // Click on the text copies it, unless the user is selecting part of it.
  const onTextClick = () => {
    if (window.getSelection()?.toString()) return;
    copyText();
  };

  const copyImage = async () => {
    try {
      await copyImageBlob(await fetchFileBlob(file.url));
      enqueueSnackbar("Image copiée", { variant: "success" });
    } catch {
      enqueueSnackbar("Impossible de copier l'image", { variant: "error" });
    }
  };

  const canOpen = file && ["image", "video", "pdf"].includes(file.kind);
  const isCard = file && (file.kind === "pdf" || file.kind === "file");

  return (
    <Paper
      sx={{
        p: { xs: 1.75, sm: 2 },
        transition: "border-color .15s",
        "&:hover": { borderColor: (t) => alpha(t.palette.primary.main, 0.35) },
        "@media (hover: hover)": {
          "& .clip-actions": { opacity: 0.55, transition: "opacity .15s" },
          "&:hover .clip-actions, &:focus-within .clip-actions": { opacity: 1 },
        },
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1, minHeight: 30 }}>
        <Tooltip title={dayjs(time).format("dddd D MMMM YYYY à HH:mm")} placement="top-start">
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 500 }}>
            {dayjs(time).fromNow()}
          </Typography>
        </Tooltip>
        <Box sx={{ flexGrow: 1 }} />
        <Stack direction="row" spacing={0.25} className="clip-actions">
          {content && (
            <Action title={copied ? "Copié" : "Copier le texte"} onClick={copyText}>
              {copied ? (
                <CheckRoundedIcon fontSize="small" color="success" />
              ) : (
                <ContentCopyRoundedIcon fontSize="small" />
              )}
            </Action>
          )}
          {canOpen && (
            <Action
              title="Ouvrir"
              component="a"
              href={fileUrl(file.url)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <OpenInNewRoundedIcon fontSize="small" />
            </Action>
          )}
          {file?.nextcloud && (
            <Action
              title={`Voir dans Nextcloud (${file.nextcloud.path})`}
              component="a"
              href={file.nextcloud.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <CloudRoundedIcon fontSize="small" />
            </Action>
          )}
          {file && (
            <Action title="Télécharger" component="a" href={fileUrl(file.downloadUrl)}>
              <DownloadRoundedIcon fontSize="small" />
            </Action>
          )}
          <Action
            title={confirm ? "Cliquer encore pour supprimer" : "Supprimer"}
            onClick={() => (confirm ? onDelete(id) : setConfirm(true))}
            sx={confirm ? { color: "error.main", bgcolor: (t) => alpha(t.palette.error.main, 0.12) } : { color: "text.secondary" }}
          >
            {confirm ? (
              <DeleteForeverRoundedIcon fontSize="small" />
            ) : (
              <DeleteOutlineRoundedIcon fontSize="small" />
            )}
          </Action>
        </Stack>
      </Stack>

      {content && (
        <Box sx={{ position: "relative" }}>
          <Box
            onClick={onTextClick}
            sx={{
              cursor: "copy",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontSize: 15,
              lineHeight: 1.6,
              px: 0.25,
              ...(isLong && !expanded
                ? {
                    maxHeight: 240,
                    overflow: "hidden",
                    maskImage: "linear-gradient(to bottom, #000 65%, transparent)",
                    WebkitMaskImage: "linear-gradient(to bottom, #000 65%, transparent)",
                  }
                : {}),
            }}
          >
            {linkify(content)}
          </Box>
          {isLong && (
            <Button size="small" onClick={() => setExpanded((v) => !v)} sx={{ mt: 0.5, ml: -0.75 }}>
              {expanded ? "Réduire" : "Afficher tout"}
            </Button>
          )}
        </Box>
      )}

      {file?.kind === "image" && (
        <Tooltip title="Cliquer pour copier l'image" placement="top" followCursor>
          <Box
            component="img"
            src={fileUrl(file.url)}
            alt={file.name}
            loading="lazy"
            onClick={copyImage}
            sx={{
              mt: content ? 1.5 : 0,
              display: "block",
              mx: "auto",
              maxWidth: "100%",
              maxHeight: 380,
              borderRadius: 2.5,
              objectFit: "contain",
              cursor: "copy",
              bgcolor: (t) => alpha(t.palette.text.primary, 0.04),
            }}
          />
        </Tooltip>
      )}

      {file?.kind === "video" && (
        <Box
          component="video"
          src={fileUrl(file.url)}
          controls
          playsInline
          preload="metadata"
          sx={{
            mt: content ? 1.5 : 0,
            display: "block",
            mx: "auto",
            width: "100%",
            maxHeight: 440,
            borderRadius: 2.5,
            bgcolor: "#000",
          }}
        />
      )}

      {isCard && (
        <Stack
          direction="row"
          spacing={1.5}
          alignItems="center"
          onClick={
            file.kind === "pdf"
              ? () => window.open(fileUrl(file.url), "_blank", "noopener,noreferrer")
              : undefined
          }
          sx={{
            cursor: file.kind === "pdf" ? "pointer" : "default",
            mt: content ? 1.5 : 0,
            p: 1.25,
            borderRadius: 3,
            color: "inherit",
            textDecoration: "none",
            border: 1,
            borderColor: "divider",
            bgcolor: (t) => alpha(t.palette.text.primary, 0.025),
            transition: "background-color .15s",
            ...(file.kind === "pdf"
              ? { "&:hover": { bgcolor: (t) => alpha(t.palette.text.primary, 0.06) } }
              : {}),
          }}
        >
          <FileBadge name={file.name} />
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Typography variant="body2" fontWeight={600} noWrap title={file.name}>
              {file.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {[extensionOf(file.name), formatSize(file.size)].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
          <Button
            size="small"
            variant="outlined"
            component="a"
            href={fileUrl(file.downloadUrl)}
            onClick={(e) => e.stopPropagation()}
            startIcon={<DownloadRoundedIcon />}
            sx={{ flexShrink: 0, borderColor: "divider", color: "text.primary" }}
          >
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
              Télécharger
            </Box>
            <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
              Fichier
            </Box>
          </Button>
        </Stack>
      )}
    </Paper>
  );
}
