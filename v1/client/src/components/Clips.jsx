import { Stack, Typography, Skeleton, Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import ContentPasteGoRoundedIcon from "@mui/icons-material/ContentPasteGoRounded";
import SearchOffRoundedIcon from "@mui/icons-material/SearchOffRounded";

import Clip from "./Clip.jsx";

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

  return (
    <Stack spacing={1.5}>
      {clips.map((clip) => (
        <Clip key={clip.id} clip={clip} onDelete={canDelete(clip) ? onDelete : null} />
      ))}
    </Stack>
  );
}
