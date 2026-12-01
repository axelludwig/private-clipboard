import { Stack, Typography, Skeleton, Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ContentPasteGoRoundedIcon from "@mui/icons-material/ContentPasteGoRounded";
import SearchOffRoundedIcon from "@mui/icons-material/SearchOffRounded";

import Clip, { ClipCarousel } from "./Clip.jsx";

// Group the clips of one multi-file send. A batch becomes a carousel when it
// contains at least two images; every other clip keeps its current card.
function buildItems(clips) {
  const byBatch = new Map();
  for (const clip of clips) {
    if (!clip.batch) continue;
    if (!byBatch.has(clip.batch)) byBatch.set(clip.batch, []);
    byBatch.get(clip.batch).push(clip);
  }

  const items = [];
  const inCarousel = new Set();
  for (const clip of clips) {
    if (inCarousel.has(clip.id)) continue;
    const group = clip.batch ? byBatch.get(clip.batch) || [] : [];
    const images = group.filter((c) => c.file?.kind === "image");
    if (clip.file?.kind === "image" && images.length >= 2) {
      images.forEach((c) => inCarousel.add(c.id));
      images.sort((a, b) => a.id - b.id); // send order (ids are sequential)
      items.push({ type: "carousel", clips: images });
    } else {
      items.push({ type: "clip", clip });
    }
  }
  return items;
}

export default function Clips({ clips, searching, onDelete, canDelete }) {
  if (clips === null) {
    return (
      <Stack spacing={1.5}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} variant="rounded" height={84} sx={{ borderRadius: 3.5 }} />
        ))}
      </Stack>
    );
  }

  if (!clips.length) {
    const Icon = searching ? SearchOffRoundedIcon : ContentPasteGoRoundedIcon;
    return (
      <Stack alignItems="center" spacing={1.5} sx={{ py: 7, textAlign: "center" }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: 4,
            display: "grid",
            placeItems: "center",
            color: "primary.main",
            bgcolor: (t) => alpha(t.palette.primary.main, 0.12),
          }}
        >
          <Icon />
        </Box>
        <Typography fontWeight={600}>{searching ? "Aucun résultat" : "Rien ici pour l'instant"}</Typography>
        {!searching && (
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>
            Colle un texte, une image ou un fichier (PDF, archive…) n'importe où sur la page, ou
            glisse-le ici.
          </Typography>
        )}
      </Stack>
    );
  }

  const items = buildItems(clips);

  return (
    <Stack spacing={1.5}>
      {items.map((item) =>
        item.type === "carousel" ? (
          <ClipCarousel
            key={`carousel-${item.clips[0].batch}`}
            clips={item.clips}
            onDelete={onDelete}
            canDelete={canDelete}
          />
        ) : (
          <Clip key={item.clip.id} clip={item.clip} onDelete={canDelete(item.clip) ? onDelete : null} />
        )
      )}
    </Stack>
  );
}
