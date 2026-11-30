import axios from "axios";

// Relative base: the Vite dev proxy (and your production reverse proxy)
// forward "/api" and "/socket.io" to the Node server.
export const API_BASE = import.meta.env.VITE_API_BASE || "";

const TOKEN_KEY = "pc_token";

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
    /* ignore (private mode, etc.) */
  }
}

const http = axios.create({ baseURL: `${API_BASE}/api` });

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// --- API calls -------------------------------------------------------------

export async function login(password) {
  const { data } = await http.post("/login", { password });
  return data.token;
}

export async function getClips(access) {
  const { data } = await http.get("/clips", { params: { access } });
  return data;
}

export async function createClip(payload) {
  const { data } = await http.post("/clips", payload);
  return data;
}

export async function deleteClip(id) {
  await http.delete(`/clips/${id}`);
}

export async function uploadImage(file) {
  const form = new FormData();
  form.append("image", file, file.name);
  const { data } = await http.post("/upload", form);
  return data.imagesrc;
}

/** URL for displaying an image in an <img> tag (token passed as query param). */
export function imageUrl(name) {
  const token = getToken();
  return `${API_BASE}/api/images/${encodeURIComponent(name)}?token=${encodeURIComponent(token || "")}`;
}

/** Fetch an image as a Blob (used for clipboard copy and download). */
export async function fetchImageBlob(name) {
  const { data } = await http.get(`/images/${encodeURIComponent(name)}`, {
    responseType: "blob",
  });
  return data;
}

export default http;
