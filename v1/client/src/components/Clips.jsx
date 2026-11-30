import { Stack, Typography } from "@mui/material";
import { useSnackbar } from "notistack";

import Clip from "./Clip.jsx";
import { deleteClip as apiDeleteClip } from "../api/client.js";

export default function Clips({ clips, onChanged }) {
  const { enqueueSnackbar } = useSnackbar();

  const handleDelete = async (id) => {
    try {
      await apiDeleteClip(id);
      enqueueSnackbar("Clip deleted", { variant: "info" });
      onChanged?.();
    } catch {
      enqueueSnackbar("Could not delete clip", { variant: "error" });
    }
  };

  if (!clips?.length) {
    return (
      <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 4 }}>
        No clips yet.
      </Typography>
    );
  }

  return (
    <Stack spacing={1.5}>
      {clips.map((clip) => (
        <Clip key={clip.id} clip={clip} onDelete={handleDelete} />
      ))}
    </Stack>
  );
}
