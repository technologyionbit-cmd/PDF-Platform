import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { staticSecurityHeaders } from "../deploy/security-policy.mjs";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Where the dev server forwards /api/* (keeps the session cookie same-origin in development).
  const target = new URL(env.VITE_DEV_API_TARGET || "http://127.0.0.1:8000/api");
  const targetPath = target.pathname.replace(/\/+$/, "");
  const proxy = {
    "/api": {
      target: target.origin,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, targetPath),
    },
  };

  return {
    plugins: [react()],
    // `npm run dev` sends no Content-Security-Policy: the dev server injects inline
    // scripts (React refresh) that the production policy rightly forbids.
    server: {
      host: "localhost",
      port: 5173,
      // Never fall back to another port: the API only trusts the configured dev origin
      // (CORS_ALLOWED_ORIGINS), so a silent move to e.g. :5174 makes every POST fail with 403.
      strictPort: true,
      proxy,
    },
    // `npm run preview` serves the production build with the same security headers as the
    // generated web-server configs (deploy/security-policy.mjs), so the policy can be tested
    // without Apache or nginx. CSP_MODE=enforce (default) | report | off.
    preview: {
      host: "localhost",
      port: 4173,
      proxy,
      headers: Object.fromEntries(
        staticSecurityHeaders({
          mode: env.CSP_MODE || "enforce",
          firebaseAuthDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "",
        }),
      ),
    },
  };
});
