import { Paper, Stack, Box, Typography, IconButton, Tooltip } from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import DownloadIcon from "@mui/icons-material/CloudDownload";
import DeleteIcon from "@mui/icons-material/Delete";
import dayjs from "dayjs";
import { useSnackbar } from "notistack";

import { imageUrl, fetchImageBlob } from "../api/client.js";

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

export default function Clip({ clip, onDelete }) {
  const { enqueueSnackbar } = useSnackbar();
  const { id, content, imagesrc, time } = clip;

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
            {content || "(image only)"}
          </Box>
        </Tooltip>

        <Tooltip title={dayjs(time).format("MMMM D YYYY, HH:mm")}>
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap", mt: 0.5 }}>
            {dayjs(time).format("DD/MM/YY")}
          </Typography>
        </Tooltip>

        {imagesrc && (
          <Tooltip title="Download image">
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

      {imagesrc && (
        <Tooltip title="Click to copy image">
          <Box
            component="img"
            src={imageUrl(imagesrc)}
            alt=""
            loading="lazy"
            onClick={copyImage}
            sx={{
              mt: 1,
              maxWidth: "100%",
              maxHeight: 300,
              borderRadius: 1,
              objectFit: "contain",
              cursor: "pointer",
              display: "block",
            }}
          />
        </Tooltip>
      )}
    </Paper>
  );
}
