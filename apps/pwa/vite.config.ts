import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { buildAppVersion } from './build/app-version.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = env['VITE_API_URL'] ?? 'http://localhost:3000';

  return {
    plugins: [
      // Must come before the React plugin: it writes `routeTree.gen.ts` from `src/routes`.
      // The public screens are not split: a new archer's first screen paints without waiting for
      // one more request after the main JS (TECNICO §14).
      tanstackRouter({
        target: 'react',
        autoCodeSplitting: true,
        codeSplittingOptions: {
          // Sign-in is the first screen, so it travels with the shell. Signing up and recovering the
          // password happen once: they load when they are opened (TECNICO §14).
          splitBehavior: ({ routeId }) =>
            routeId === '/_guest' || routeId === '/_guest/sign-in' ? [] : undefined,
        },
      }),
      react(),
      tailwindcss(),
      VitePWA({
        // The new version is offered, never forced: an archer may be mid-entry on the range.
        registerType: 'prompt',
        includeAssets: ['favicon-32.png', 'apple-touch-icon.png'],
        manifest: {
          name: 'Sight Mapper',
          short_name: 'Sight Mapper',
          description: 'Marcas de mira para arqueros · Sight marks for archers',
          lang: 'es',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0b1b45',
          theme_color: '#0b1b45',
          icons: [
            { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest,woff2}'],
          navigateFallback: '/index.html',
          // The API and the identity endpoints are never answered from the cache.
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    define: {
      // The root package.json, plus the commit outside production (RF-X-03, F1-38).
      __APP_VERSION__: JSON.stringify(
        buildAppVersion(new URL('../../package.json', import.meta.url)),
      ),
    },
    server: {
      port: 5173,
      // Same origin in development: the session cookie needs no CORS dance.
      proxy: { '/api': { target: apiUrl, changeOrigin: false } },
      // The screens are split by route, so Vite would transform each one on its first visit. On a busy
      // machine that took longer than the 5 s the E2E waits for a heading (F1-44).
      warmup: { clientFiles: ['./src/features/**/*-screen.tsx'] },
      // The E2E writes its traces here while it runs, HTML included: to Vite that is a page that
      // changed, and it reloads the screen another step is reading.
      watch: { ignored: ['**/e2e-results/**', '**/playwright-report/**'] },
    },
    build: {
      sourcemap: true,
      rollupOptions: {
        output: {
          // The libraries in one file instead of a dozen shared fragments: on a slow connection
          // every extra request costs more than the few kilobytes the split saves (TECNICO §14).
          // Classic Zod stays out: only the lazy screens use it.
          manualChunks(id: string) {
            const path = id.split(String.fromCharCode(92)).join('/');
            if (!path.includes('/node_modules/')) return undefined;
            if (/\/zod\/v4\/(classic|locales)\//.test(path)) return undefined;
            if (/\/zod\/(index|v4\/index)\.js$/.test(path)) return undefined;
            // Only classic Zod turns schemas into JSON Schema: it travels with it.
            if (/\/zod\/v4\/core\/(to-json-schema|json-schema-[\w-]+)\.js$/.test(path))
              return undefined;
            return 'vendor';
          },
        },
      },
    },
  };
});
