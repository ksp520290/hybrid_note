import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base は相対パス './' をデフォルトにしているので、
// GitHub Pages のどのリポジトリ名(サブパス)でもそのまま動作します。
// 絶対パスにしたい場合は VITE_BASE=/repo-name/ をビルド時に指定してください。
export default defineConfig({
  base: process.env.VITE_BASE || './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'ハイブリッドノート',
        short_name: 'HybridNote',
        description: 'PDF・手書き・タイピングを自由に重ねられるノートアプリ',
        theme_color: '#1e293b',
        background_color: '#f1f5f9',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,webmanifest}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true
      }
    })
  ],
  build: { target: 'es2022' }
});
