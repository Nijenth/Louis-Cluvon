// ============================================================
// FILE: frontend/vite.config.ts
// PURPOSE: Configure Vite for Louis Cluvon's React frontend.
// ============================================================

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // SECTION 1: Enable React support.
  plugins: [react()],

  // SECTION 2: Configure the development server.
  server: {
    proxy: {
      // Requests beginning with /api are forwarded to Express.
      // End-to-end tests point this at their own API server.
      "/api": {
        target: process.env.LC_API_PROXY_TARGET ?? "http://127.0.0.1:3001",
        changeOrigin: true,
      },
    },
  },
});