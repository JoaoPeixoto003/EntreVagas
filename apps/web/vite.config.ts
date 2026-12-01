import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export function catalogOrigin(value: string) {
  if (!value) return "";
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value || url.port)
    throw new Error(
      "VITE_CATALOG_API_ORIGIN deve ser uma origem HTTPS exata, sem caminho ou porta.",
    );
  return url.origin;
}

export default defineConfig(({ mode }) => {
  const values = loadEnv(mode, process.cwd(), "VITE_");
  const origin = catalogOrigin(values.VITE_CATALOG_API_ORIGIN ?? "");
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    "connect-src 'self'" + (origin ? " " + origin : ""),
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join("; ");
  return {
    envPrefix: [],
    define: {
      "import.meta.env.VITE_CATALOG_API_ORIGIN": JSON.stringify(origin),
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: "entrevagas-pages-headers",
        apply: "build",
        generateBundle() {
          this.emitFile({
            type: "asset",
            fileName: "_headers",
            source: [
              "/*",
              "  Content-Security-Policy: " + policy,
              "  Referrer-Policy: no-referrer",
              "  X-Content-Type-Options: nosniff",
              "  X-Frame-Options: DENY",
              "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
              "  Strict-Transport-Security: max-age=31536000",
              "",
            ].join("\n"),
          });
        },
      },
    ],
    server: { proxy: { "/api": "http://127.0.0.1:8787" } },
  };
});
