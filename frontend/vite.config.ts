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
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
      },
    },
  },
});