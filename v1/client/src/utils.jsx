import { Link } from "@mui/material";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import "dayjs/locale/fr";

dayjs.extend(relativeTime);
dayjs.locale("fr");

export { dayjs };

export function formatSize(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} o`;
  const units = ["Ko", "Mo", "Go"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

export function extensionOf(name) {
  const m = /\.([a-z0-9]{1,8})$/i.exec(name || "");
  return m ? m[1].toUpperCase() : "";
}

const URL_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g;

/** Text with http(s) links made clickable (React text nodes, no HTML injection). */
export function linkify(text) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <Link
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        sx={{ wordBreak: "break-all" }}
      >
        {part}
      </Link>
    ) : (
      part
    )
  );
}

/** Copy an image Blob to the clipboard (browsers reliably accept PNG only). */
export async function copyImageBlob(blob) {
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
