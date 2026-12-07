import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

const base = process.env.VITE_BASE ?? "/spellPrac/";

export default defineConfig({
  base,
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
  plugins: [
    VitePWA({
      // Prompt, not silent autoUpdate, so a parent can tap Update app.
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "SpellPrac",
        short_name: "SpellPrac",
        description: "Spelling practice for children aged 3 to 5, with pictures, speech, and big letter tiles.",
        theme_color: "#fff6ea",
        background_color: "#fff6ea",
        display: "standalone",
        orientation: "any",
        start_url: base,
        scope: base,
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          {
            src: "icon-512-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest}"],
        navigateFallback: "index.html",
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        cacheId: "spellprac-v1",
      },
    }),
  ],
});
