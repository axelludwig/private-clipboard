import { useCallback, useEffect, useRef, useState } from "react";
import { Paper, Stack, Box, Typography, IconButton, Tooltip, Button, Skeleton, Dialog } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import DownloadRoundedIcon from "@mui/icons-material/DownloadRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import DeleteForeverRoundedIcon from "@mui/icons-material/DeleteForeverRounded";
import CloudRoundedIcon from "@mui/icons-material/CloudRounded";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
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

const MAX_IMAGE_HEIGHT = 380;
const SLIDE_HEIGHT = 300; // every image of a batch has this height (width follows its ratio)
const MAX_VIDEO_HEIGHT = 440;

const paperSx = {
  p: { xs: 1.75, sm: 2 },
  transition: "border-color .15s",
  "&:hover": { borderColor: (t) => alpha(t.palette.primary.main, 0.35) },
  "@media (hover: hover)": {
    "& .clip-actions": { opacity: 0.55, transition: "opacity .15s" },
    "&:hover .clip-actions, &:focus-within .clip-actions": { opacity: 1 },
  },
};

// Image or video that reserves its final size up-front (width/height measured
// at upload) so the list does not jump, with a skeleton until it has loaded.
// Older clips without dimensions get a placeholder of a fixed height instead.
function Media({ file, spaced, onCopyImage, fixedHeight }) {
  const [loaded, setLoaded] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const isVideo = file.kind === "video";
  const maxH = isVideo ? MAX_VIDEO_HEIGHT : MAX_IMAGE_HEIGHT;
  const { width: w, height: h } = file;
  const hasDims = w > 0 && h > 0;

  // Explicit width keeps the frame as wide as the slide (clamped by the
  // container through maxWidth) while aspect-ratio derives the height, so the
  // image is never cropped and never exceeds MAX_IMAGE_HEIGHT.
  const fitWidth = hasDims ? Math.max(1, Math.round(Math.min(w, (maxH * w) / h))) : 0;

  const wrapSx = hasDims
    ? fixedHeight
      ? // carousel: same height for every slide, width follows the ratio
        { height: fixedHeight, width: Math.round((fixedHeight * w) / h), flex: "0 0 auto" }
      : {
          width: `${fitWidth}px`,
          maxWidth: "100%",
          aspectRatio: `${w} / ${h}`,
        }
    : isVideo
      ? { width: "100%", ...(loaded ? {} : { minHeight: 220 }) }
      : { width: "fit-content", maxWidth: "100%", ...(loaded ? {} : { width: "100%", height: 200 }) };

  const mediaSx = {
    display: "block",
    borderRadius: 2.5,
    opacity: loaded ? 1 : 0,
    transition: "opacity .25s ease",
    ...(hasDims
      ? { width: "100%", height: "100%", objectFit: "contain" }
      : { maxWidth: "100%", maxHeight: maxH, ...(isVideo ? { width: "100%" } : { objectFit: "contain" }) }),
  };

  const onReady = () => setLoaded(true);
  // An image already in the browser cache may be complete before React listens.
  const imgRef = (el) => {
    if (el && el.complete && el.naturalWidth && !loaded) setLoaded(true);
  };

  return (
    <Box sx={{ position: "relative", mt: spaced ? 1.5 : 0, mx: "auto", ...wrapSx }}>
      {!loaded && (
        <Skeleton
          variant="rounded"
          animation="wave"
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", borderRadius: 2.5 }}
        />
      )}
      {isVideo ? (
        <Box
          component="video"
          src={fileUrl(file.url)}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={onReady}
          onError={onReady}
          sx={{ ...mediaSx, bgcolor: "#000" }}
        />
      ) : (
        <Tooltip title="Cliquer pour agrandir" placement="top" followCursor>
          <Box
            component="img"
            ref={imgRef}
            src={fileUrl(file.url)}
            alt={file.name}
            loading="lazy"
            onLoad={onReady}
            onError={onReady}
            onClick={() => setEnlarged(true)}
            sx={{
              ...mediaSx,
              cursor: "zoom-in",
              bgcolor: (t) => alpha(t.palette.text.primary, 0.04),
            }}
          />
        </Tooltip>
      )}
      {!isVideo && (
        <Dialog
          open={enlarged}
          onClose={() => setEnlarged(false)}
          maxWidth={false}
          PaperProps={{ sx: { bgcolor: "transparent", boxShadow: "none", backgroundImage: "none", m: 2 } }}
        >
          <Box sx={{ position: "relative" }}>
            <Box
              component="img"
              src={fileUrl(file.url)}
              alt={file.name}
              sx={{
                display: "block",
                maxWidth: "92vw",
                maxHeight: "88vh",
                objectFit: "contain",
                borderRadius: 2.5,
                bgcolor: (t) => t.palette.background.paper,
              }}
            />
            <Stack direction="row" spacing={1} sx={{ position: "absolute", top: 8, right: 8 }}>
              <Tooltip title="Télécharger">
                <IconButton
                  component="a"
                  href={fileUrl(file.downloadUrl)}
                  sx={{ color: "text.primary", bgcolor: (t) => alpha(t.palette.background.paper, 0.9) }}
                >
                  <DownloadRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Copier l'image">
                <IconButton
                  onClick={onCopyImage}
                  sx={{ color: "text.primary", bgcolor: (t) => alpha(t.palette.background.paper, 0.9) }}
                >
                  <ContentCopyRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Fermer">
                <IconButton
                  onClick={() => setEnlarged(false)}
                  sx={{ color: "text.primary", bgcolor: (t) => alpha(t.palette.background.paper, 0.9) }}
                >
                  <CloseRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>
          </Box>
        </Dialog>
      )}
    </Box>
  );
}

function useCopyImage() {
  const { enqueueSnackbar } = useSnackbar();
  return async (url) => {
    try {
      await copyImageBlob(await fetchFileBlob(url));
      enqueueSnackbar("Image copiée", { variant: "success" });
    } catch {
      enqueueSnackbar("Impossible de copier l'image", { variant: "error" });
    }
  };
}

function ClipHeader({ clip, onDelete }) {
  const { enqueueSnackbar } = useSnackbar();
  const { id, content, file, time } = clip;
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);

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

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      enqueueSnackbar("Copie impossible", { variant: "error" });
    }
  };

  const canOpen = file && ["image", "video", "pdf"].includes(file.kind);

  return (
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
        {onDelete && (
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
        )}
      </Stack>
    </Stack>
  );
}

function ClipText({ content }) {
  const { enqueueSnackbar } = useSnackbar();
  const [expanded, setExpanded] = useState(false);

  const isLong = content.length > LONG_CHARS || content.split("\n").length > LONG_LINES;

  // Click on the text copies it, unless the user is selecting part of it.
  const onTextClick = async () => {
    if (window.getSelection()?.toString()) return;
    try {
      await navigator.clipboard.writeText(content);
    } catch {
      enqueueSnackbar("Copie impossible", { variant: "error" });
    }
  };

  return (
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
  );
}

// Arrow outside the images: it never covers a picture.
function CarouselArrow({ side, disabled, onClick }) {
  const Icon = side === "left" ? ChevronLeftRoundedIcon : ChevronRightRoundedIcon;
  return (
    <IconButton
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Image précédente" : "Image suivante"}
      size="small"
      sx={{
        flexShrink: 0,
        color: "text.primary",
        border: 1,
        borderColor: "divider",
        bgcolor: (t) => alpha(t.palette.background.paper, 0.9),
        "&:hover": { bgcolor: (t) => alpha(t.palette.background.paper, 1) },
        "&.Mui-disabled": { opacity: 0.35 },
      }}
    >
      <Icon fontSize="small" />
    </IconButton>
  );
}

// A batch of image clips created together. Every image is shown at the same
// height. If they fit in the width they sit centred with no controls; otherwise
// the row scrolls with snapping, and arrows, dots and a counter appear.
// The text sent with the batch stays visible above it; the header/actions
// follow the image nearest to the centre of the row.
export function ClipCarousel({ clips, onDelete, canDelete }) {
  const copyImage = useCopyImage();
  const track = useRef(null);
  const wheelLock = useRef(0);
  const [index, setIndex] = useState(0);
  const [overflow, setOverflow] = useState(false);
  const [edges, setEdges] = useState({ start: true, end: true });

  const count = clips.length;
  // Deleting a slide can shrink the batch; keep the index in range.
  const safe = Math.min(index, count - 1);
  const current = clips[safe];
  const firstContent = clips[0]?.content || "";
  const showControls = overflow && count > 1;

  // Reads the row: whether it overflows, where it is, which image is centred.
  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setOverflow(max > 1);
    setEdges({ start: el.scrollLeft <= 1, end: el.scrollLeft >= max - 1 });
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    Array.from(el.children).forEach((c, i) => {
      const dist = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    setIndex(best);
  }, []);

  // Re-measure whenever the row or one of its images changes size.
  useEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [clips, measure]);

  const goTo = (i) => {
    const el = track.current;
    if (!el) return;
    const target = Math.max(0, Math.min(count - 1, i));
    const slide = el.children[target];
    if (!slide) return;
    const left = slide.offsetLeft + slide.offsetWidth / 2 - el.clientWidth / 2;
    el.scrollTo({ left, behavior: "smooth" });
  };
  const prev = () => goTo(safe - 1);
  const next = () => goTo(safe + 1);

  // Shift + wheel steps through the images. Non-passive so the page does not
  // scroll meanwhile; a short lock keeps one gesture to one step.
  useEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      if (!e.shiftKey) return;
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!delta) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelLock.current < 300) return;
      wheelLock.current = now;
      if (delta > 0) goTo(safe + 1);
      else goTo(safe - 1);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [safe, count]);

  const onKeyDown = (e) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      prev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      next();
    }
  };

  // Soft fade on the side that still has images hidden, instead of a hard cut.
  const fadeLeft = overflow && !edges.start;
  const fadeRight = overflow && !edges.end;
  const mask = overflow
    ? `linear-gradient(to right, ${fadeLeft ? "transparent 0px, #000 32px" : "#000 0px"}, ${
        fadeRight ? "#000 calc(100% - 32px), transparent 100%" : "#000 100%"
      })`
    : undefined;

  const del = canDelete && !canDelete(current) ? null : onDelete;

  return (
    <Paper sx={paperSx}>
      <ClipHeader key={current.id} clip={current} onDelete={del} />
      {firstContent && <ClipText content={firstContent} />}

      <Box sx={{ mt: firstContent ? 1.5 : 0 }}>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
          {showControls && <CarouselArrow side="left" disabled={edges.start} onClick={prev} />}

          <Box
            ref={track}
            tabIndex={0}
            role="group"
            aria-roledescription="carrousel"
            aria-label={`${count} images`}
            onKeyDown={onKeyDown}
            onScroll={measure}
            sx={{
              position: "relative",
              flex: "1 1 auto",
              minWidth: 0,
              display: "flex",
              gap: 1,
              py: 0.5,
              justifyContent: overflow ? "flex-start" : "center",
              overflowX: "auto",
              overflowY: "hidden",
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
              scrollSnapType: overflow ? "x mandatory" : "none",
              overscrollBehaviorX: "contain",
              maskImage: mask,
              WebkitMaskImage: mask,
              outline: "none",
              borderRadius: 2.5,
              "&:focus-visible": { boxShadow: (t) => `0 0 0 3px ${alpha(t.palette.primary.main, 0.4)}` },
            }}
          >
            {clips.map((c) => (
              <Box key={c.id} sx={{ flex: "0 0 auto", scrollSnapAlign: "center" }}>
                <Media
                  file={c.file}
                  spaced={false}
                  fixedHeight={SLIDE_HEIGHT}
                  onCopyImage={() => copyImage(c.file.url)}
                />
              </Box>
            ))}
          </Box>

          {showControls && <CarouselArrow side="right" disabled={edges.end} onClick={next} />}
        </Stack>

        {showControls && (
          <Stack direction="row" alignItems="center" justifyContent="center" spacing={1.5} sx={{ mt: 0.75 }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, lineHeight: 1 }}>
              {safe + 1} / {count}
            </Typography>
            <Stack direction="row" spacing={0.5}>
              {clips.map((c, i) => (
                <Box
                  component="button"
                  key={c.id}
                  type="button"
                  aria-label={`Image ${i + 1}`}
                  onClick={() => goTo(i)}
                  sx={{
                    p: 0,
                    border: 0,
                    cursor: "pointer",
                    width: i === safe ? 14 : 6,
                    height: 6,
                    borderRadius: 999,
                    transition: "width .2s, background-color .2s",
                    bgcolor: i === safe ? "primary.main" : (t) => alpha(t.palette.text.primary, 0.25),
                  }}
                />
              ))}
            </Stack>
          </Stack>
        )}
      </Box>
    </Paper>
  );
}

export default function Clip({ clip, onDelete }) {
  const copyImage = useCopyImage();
  const { content, file } = clip;

  const isCard = file && (file.kind === "pdf" || file.kind === "file");

  return (
    <Paper sx={paperSx}>
      <ClipHeader clip={clip} onDelete={onDelete} />

      {content && <ClipText content={content} />}

      {(file?.kind === "image" || file?.kind === "video") && (
        <Media file={file} spaced={!!content} onCopyImage={() => copyImage(file.url)} />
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
