import { Box } from "@mui/material";
import ContentPasteRoundedIcon from "@mui/icons-material/ContentPasteRounded";

export default function Logo({ size = 34 }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: size * 0.3 + "px",
        display: "grid",
        placeItems: "center",
        color: "#fff",
        background: "linear-gradient(135deg, #8B7BFF 0%, #5B4BFF 55%, #3D2FE0 100%)",
        boxShadow: "0 4px 14px rgba(91, 75, 255, 0.35)",
      }}
    >
      <ContentPasteRoundedIcon sx={{ fontSize: size * 0.56 }} />
    </Box>
  );
}
