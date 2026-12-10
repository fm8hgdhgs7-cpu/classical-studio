import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

// BASE_PATH lets the same build be served from a sub-folder (e.g. GitHub Pages).
const base = process.env.BASE_PATH ?? './';
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { target: 'safari15', chunkSizeWarningLimit: 2500 },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['apple-touch-icon.png', 'icon.svg'],
      manifest: {
        name: 'Classico',
        short_name: 'Classico',
        description: 'Sheet music, annotations, metronome, tuner and practice planner for classical musicians',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        background_color: '#f6f8f9',
        theme_color: '#0e9fb3',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The whole app (including the PDF.js worker) is precached: it opens with no connection.
        // PDF.js decoders and standard fonts too, so scanned scores open offline;
        // the large CJK character maps are cached on first use instead.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,wasm,pfb,ttf,icc}'],
        globIgnores: ['pdfjs/cmaps/**'],
        runtimeCaching: [{
          urlPattern: /\/pdfjs\/cmaps\//,
          handler: 'CacheFirst',
          options: { cacheName: 'pdfjs-cmaps', expiration: { maxEntries: 200 } },
        }],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
});
