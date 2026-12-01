import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Served from https://<owner>.github.io/<repo>/ on GitHub Pages.
const base = process.env.BASE_PATH ?? '/wardrove/'

export default defineConfig({
  base,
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
      },
    }),
  ],
})
