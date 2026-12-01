import axios from "axios";

// Relative base: the Vite dev proxy (and the production reverse proxy)
// forward "/api" and "/socket.io" to the Node server.
export const API_BASE = import.meta.env.VITE_API_BASE || "";
const FREE_KEY = "pc_free_token";
const DELETE_KEYS = "pc_delete_keys"; // { clipId: key } for the clips created in this browser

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

function readDeleteKeys() {
  try {
    const v = JSON.parse(localStorage.getItem(DELETE_KEYS) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function writeDeleteKeys(keys) {
  try {
    localStorage.setItem(DELETE_KEYS, JSON.stringify(keys));
  } catch {
    /* private mode, etc. */
  }
}

/** True when this browser created the clip (it holds its delete key). */
export function hasDeleteKey(id) {
  return !!readDeleteKeys()[id];
}

/** Forget the keys of clips that no longer exist. */
export function pruneDeleteKeys(existingIds) {
  const keys = readDeleteKeys();
  const keep = new Set(existingIds.map(String));
  let changed = false;
  for (const id of Object.keys(keys)) {
    if (!keep.has(id)) {
      delete keys[id];
      changed = true;
    }
  }
  if (changed) writeDeleteKeys(keys);
}

function rememberDeleteKey(clip) {
  if (!clip || !clip.deleteKey) return clip;
  const keys = readDeleteKeys();
  keys[clip.id] = clip.deleteKey;
  writeDeleteKeys(keys);
  const { deleteKey, ...rest } = clip;
  return rest;
}

const http = axios.create({ baseURL: `${API_BASE}/api` });

http.interceptors.request.use((config) => {
  // The saved token may be the owner's or a personal one: send it in both
  // headers and let the server tell which it is.
  const token = getFreeToken();
  if (token) {
    config.headers["X-Free-Token"] = token;
    config.headers["X-Access-Token"] = token;
  }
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

// Owner only: personal tokens.
export async function listAccessTokens() {
  const { data } = await http.get("/access-tokens");
  return data;
}

export async function createAccessToken(label) {
  const { data } = await http.post("/access-tokens", { label });
  return data;
}

export async function revokeAccessToken(id) {
  await http.delete(`/access-tokens/${id}`);
}

// Owner only: lift the per-minute cap of personal tokens for N minutes (0 = restore it).
export async function setMembersUnlock(minutes) {
  const { data } = await http.post("/members-unlock", { minutes });
  return data;
}

export async function getClips(access) {
  const { data } = await http.get("/clips", { params: { access } });
  return data;
}

/** Create a clip with optional file. onProgress receives 0-100 during upload. */
export async function createClip({ content, isPrivate, file, width, height, batch }, onProgress) {
  if (!file) {
    const { data } = await http.post("/clips", { content, private: isPrivate, batch });
    return rememberDeleteKey(data);
  }
  const form = new FormData();
  form.append("content", content || "");
  form.append("private", isPrivate ? "1" : "0");
  if (batch) form.append("batch", batch);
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
  return rememberDeleteKey(data);
}

export async function deleteClip(id) {
  const key = readDeleteKeys()[id];
  await http.delete(`/clips/${id}`, { headers: key ? { "X-Delete-Key": key } : {} });
  const keys = readDeleteKeys();
  if (keys[id]) {
    delete keys[id];
    writeDeleteKeys(keys);
  }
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
