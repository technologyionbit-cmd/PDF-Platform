import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Where the dev server forwards /api/* (keeps the session cookie same-origin in development).
  const target = new URL(env.VITE_DEV_API_TARGET || "http://127.0.0.1:8000/api");
  const targetPath = target.pathname.replace(/\/+$/, "");

  return {
    plugins: [react()],
    server: {
      host: "localhost",
      port: 5173,
      proxy: {
        "/api": {
          target: target.origin,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, targetPath),
        },
      },
    },
  };
});
