import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'

// Version of the on-device segmenter runtime, used to bust its cache on upgrades.
const mediapipe = JSON.parse(
  readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url), 'utf8'),
).version as string

// Served from https://<owner>.github.io/<repo>/ on GitHub Pages.
const base = process.env.BASE_PATH ?? '/wardrove/'

export default defineConfig({
  base,
  define: { __MEDIAPIPE_VERSION__: JSON.stringify(mediapipe) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Wardrove',
        short_name: 'Wardrove',
        description: 'Scan and organise your wardrobe from your phone.',
        theme_color: '#2f5d4e',
        background_color: '#f5f2ec',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        // Android: lets you share a photo or a shop page from Chrome to Wardrove.
        share_target: {
          action: `${base}share-target`,
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [{ name: 'image', accept: ['image/*'] }],
          },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        importScripts: ['share-target.js'],
        navigateFallback: 'index.html',
        // GitHub and Anthropic API calls must never be served from the SW cache.
        navigateFallbackDenylist: [/^\/api\//],
        // The garment recogniser (model + runtime, ~20 MB) is too big to
        // precache: it is cached the first time the camera uses it.
        globIgnores: ['**/segment/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith(`${base}segment/`),
            handler: 'CacheFirst',
            options: { cacheName: 'segmenter', expiration: { maxEntries: 6 } },
          },
        ],
      },
    }),
  ],
})
