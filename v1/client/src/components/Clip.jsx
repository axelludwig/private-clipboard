import { useState } from "react";
import { Paper, Stack, Box, Typography, IconButton, Tooltip, Skeleton } from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DownloadIcon from "@mui/icons-material/CloudDownload";
import DeleteIcon from "@mui/icons-material/Delete";
import dayjs from "dayjs";
import { useSnackbar } from "notistack";

import { imageUrl, fetchImageBlob } from "../api/client.js";

const MAX_MEDIA_HEIGHT = 320;

// Copy a Blob image to the clipboard. Browsers only reliably accept PNG,
// so non-PNG images are converted on a canvas first.
async function copyImageBlobToClipboard(blob) {
  let out = blob;
  if (blob.type !== "image/png") {
    out = await new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(blob);
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext("2d").drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("convert failed"))), "image/png");
      };
      img.onerror = reject;
      img.src = url;
    });
  }
  await navigator.clipboard.write([new ClipboardItem({ "image/png": out })]);
}

// Media viewer that reserves its final size up-front (via known width/height)
// so the layout does not jump, with a skeleton shown until it has loaded.
function Media({ clip, onCopyImage }) {
  const { imagesrc, mediatype, width, height } = clip;
  const [loaded, setLoaded] = useState(false);
  const isVideo = mediatype === "video";
  const hasDims = width > 0 && height > 0;

  // With known dimensions: cap the rendered height while keeping the exact
  // aspect ratio, so the reserved box equals the final box (no layout shift).
  const wrapSx = hasDims
    ? {
        width: "100%",
        maxWidth: `${Math.round(Math.min(width, (MAX_MEDIA_HEIGHT * width) / height))}px`,
        aspectRatio: `${width} / ${height}`,
      }
    : { width: "100%", maxWidth: 480, ...(loaded ? {} : { minHeight: 180 }) };

  const mediaSx = {
    display: "block",
    width: "100%",
    height: hasDims ? "100%" : "auto",
    borderRadius: 1,
    objectFit: "contain",
    opacity: loaded ? 1 : 0,
    transition: "opacity .25s ease",
  };

  return (
    <Box sx={{ position: "relative", mt: 1, ...wrapSx }}>
      {!loaded && (
        <Skeleton
          variant="rectangular"
          animation="wave"
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", borderRadius: 1 }}
        />
      )}
      {isVideo ? (
        <Box
          component="video"
          src={imageUrl(imagesrc)}
          controls
          preload="metadata"
          onLoadedData={() => setLoaded(true)}
          sx={{ ...mediaSx, bgcolor: "#000" }}
        />
      ) : (
        <Tooltip title="Click to copy image">
          <Box
            component="img"
            src={imageUrl(imagesrc)}
            alt=""
            loading="lazy"
            onLoad={() => setLoaded(true)}
            onClick={onCopyImage}
            sx={{ ...mediaSx, cursor: "pointer" }}
          />
        </Tooltip>
      )}
    </Box>
  );
}

export default function Clip({ clip, onDelete }) {
  const { enqueueSnackbar } = useSnackbar();
  const { id, content, imagesrc, mediatype, time } = clip;
  const isVideo = mediatype === "video";

  const copyContent = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      enqueueSnackbar("Content copied", { variant: "success" });
    } catch {
      enqueueSnackbar("Copy failed", { variant: "error" });
    }
  };

  const copyImage = async () => {
    try {
      const blob = await fetchImageBlob(imagesrc);
      await copyImageBlobToClipboard(blob);
      enqueueSnackbar("Image copied", { variant: "success" });
    } catch {
      enqueueSnackbar("Could not copy image", { variant: "error" });
    }
  };

  const download = async () => {
    try {
      const blob = await fetchImageBlob(imagesrc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = imagesrc;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      enqueueSnackbar("Download failed", { variant: "error" });
    }
  };

  return (
    <Paper sx={{ p: 1.5 }} elevation={1}>
      <Stack direction="row" spacing={1} alignItems="flex-start">
        <Tooltip title={content ? "Click to copy" : ""} placement="top-start">
          <Box
            onClick={copyContent}
            sx={{
              flexGrow: 1,
              minWidth: 0,
              cursor: content ? "pointer" : "default",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              color: content ? "text.primary" : "text.disabled",
              fontStyle: content ? "normal" : "italic",
            }}
          >
            {content || (imagesrc ? `(${isVideo ? "video" : "image"} only)` : "")}
          </Box>
        </Tooltip>

        <Tooltip title={dayjs(time).format("MMMM D YYYY, HH:mm")}>
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap", mt: 0.5 }}>
            {dayjs(time).format("DD/MM/YY")}
          </Typography>
        </Tooltip>

        {imagesrc && (
          <Tooltip title={`Download ${isVideo ? "video" : "image"}`}>
            <IconButton size="small" onClick={download}>
              <DownloadIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}

        {content && (
          <Tooltip title="Copy content">
            <IconButton size="small" onClick={copyContent}>
              <ContentCopyIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}

        <Tooltip title="Delete">
          <IconButton size="small" onClick={() => onDelete(id)}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>

      {imagesrc && <Media clip={clip} onCopyImage={copyImage} />}
    </Paper>
  );
}
