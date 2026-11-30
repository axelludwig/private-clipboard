import axios from "axios";

// Relative base: the Vite dev proxy (and the production reverse proxy)
// forward "/api" and "/socket.io" to the Node server.
export const API_BASE = import.meta.env.VITE_API_BASE || "";
const TOKEN_KEY = "pc_token";
const FREE_KEY = "pc_free_token";

/** Free-mode token (no size limit), set in the settings dialog. */
export function getFreeToken() {
  try {
    return localStorage.getItem(FREE_KEY) || "";
  } catch {
    return "";
  }
}

export function setFreeToken(value) {
  try {
    if (value) localStorage.setItem(FREE_KEY, value);
    else localStorage.removeItem(FREE_KEY);
  } catch {
    /* ignore */
  }
}

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* private mode, etc. */
  }
}

const http = axios.create({ baseURL: `${API_BASE}/api` });

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  const free = getFreeToken();
  if (free) config.headers["X-Free-Token"] = free;
  return config;
});

export async function getLimits() {
  const { data } = await http.get("/limits");
  return data;
}

export async function resetGuestQuota() {
  const { data } = await http.post("/guest-quota/reset");
  return data;
}

export async function login(password) {
  const { data } = await http.post("/login", { password });
  return data.token;
}

export async function getClips(access) {
  const { data } = await http.get("/clips", { params: { access } });
  return data;
}

/** Create a clip with optional file. onProgress receives 0-100 during upload. */
export async function createClip({ content, isPrivate, file, width, height }, onProgress) {
  if (!file) {
    const { data } = await http.post("/clips", { content, private: isPrivate });
    return data;
  }
  const form = new FormData();
  form.append("content", content || "");
  form.append("private", isPrivate ? "1" : "0");
  if (width > 0 && height > 0) {
    form.append("width", String(width));
    form.append("height", String(height));
  }
  form.append("file", file, file.name || "fichier");
  const { data } = await http.post("/clips", form, {
    timeout: 0,
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.round((e.loaded * 100) / e.total));
    },
  });
  return data;
}

export async function deleteClip(id) {
  await http.delete(`/clips/${id}`);
}

/** Signed file links come from the API as "/api/files/…". */
export function fileUrl(path) {
  return `${API_BASE}${path}`;
}

export async function fetchFileBlob(path) {
  const res = await fetch(fileUrl(path));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.blob();
}

export default http;
