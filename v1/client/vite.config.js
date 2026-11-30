import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev, the client runs on :5173 and proxies API + websocket calls to the
// API server on :8000, so the frontend code can use relative "/api" URLs.
// In production, serve the built files and let your reverse proxy forward
// "/api" and "/socket.io" to the Node server the same way.
const API_TARGET = process.env.VITE_API_TARGET || "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: true },
      "/socket.io": { target: API_TARGET, changeOrigin: true, ws: true },
    },
  },
});
