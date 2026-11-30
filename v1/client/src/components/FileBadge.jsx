import { Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import PictureAsPdfRoundedIcon from "@mui/icons-material/PictureAsPdfRounded";
import InsertDriveFileRoundedIcon from "@mui/icons-material/InsertDriveFileRounded";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import FolderZipRoundedIcon from "@mui/icons-material/FolderZipRounded";
import MovieRoundedIcon from "@mui/icons-material/MovieRounded";
import AudioFileRoundedIcon from "@mui/icons-material/AudioFileRounded";
import DescriptionRoundedIcon from "@mui/icons-material/DescriptionRounded";

const GROUPS = [
  { re: /^pdf$/, Icon: PictureAsPdfRoundedIcon, color: "#F0524F" },
  { re: /^(png|jpe?g|gif|webp|avif|bmp|svg|heic|tiff?)$/, Icon: ImageRoundedIcon, color: "#2FB57C" },
  { re: /^(zip|rar|7z|tar|gz|tgz|bz2|xz)$/, Icon: FolderZipRoundedIcon, color: "#E9A23B" },
  { re: /^(mp4|mkv|mov|avi|webm)$/, Icon: MovieRoundedIcon, color: "#E2559B" },
  { re: /^(mp3|wav|flac|ogg|m4a|opus)$/, Icon: AudioFileRoundedIcon, color: "#3BA7E9" },
  { re: /^(docx?|odt|rtf|txt|md|xlsx?|ods|csv|pptx?|odp)$/, Icon: DescriptionRoundedIcon, color: "#4F7BF0" },
];

export default function FileBadge({ name, size = 44 }) {
  const ext = (/\.([a-z0-9]+)$/i.exec(name || "")?.[1] || "").toLowerCase();
  const { Icon, color } = GROUPS.find((g) => g.re.test(ext)) || {
    Icon: InsertDriveFileRoundedIcon,
    color: "#8A8AA0",
  };
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: 2.5,
        display: "grid",
        placeItems: "center",
        color,
        bgcolor: alpha(color, 0.14),
      }}
    >
      <Icon sx={{ fontSize: size * 0.55 }} />
    </Box>
  );
}
