// vite.config.ts — Electron + Vite configuration
// Uses vite-plugin-electron to bundle main, preload, and renderer

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import renderer from 'vite-plugin-electron-renderer';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),
    electron([
      {
        entry: 'src/main.ts',
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron', 'electron-updater', 'electron-store'],
            },
          },
        },
      },
      {
        entry: 'src/preload.ts',
        onstart(options) {
          options.reload();
        },
        vite: {
          build: {
            outDir: 'dist-electron',
            rollupOptions: {
              external: ['electron'],
            },
          },
        },
      },
    ]),
    renderer(),
  ],
  resolve: {
    alias: {
      // Route web's @ alias to web's src directory for web imports
      '@': path.resolve(__dirname, '../web/src'),
      '@balloo/shared': path.resolve(__dirname, '../shared/src'),
      '@balloo/web': path.resolve(__dirname, '../web/src'),
      // Канал «Сообщить о баге» (тик. 1796900310) живёт в @balloo/ui — рендер
      // подключает его напрямую, а не только транзитивно через @balloo/web.
      '@balloo/ui': path.resolve(__dirname, '../ui/src'),
    },
  },
  build: {
    outDir: 'dist-renderer',
    emptyOutDir: true,
  },
  server: {
    port: 5180,
    // Сервер слушает 3100 (packages/server, PORT по умолчанию). Ранее здесь был
    // порт 3000 — прокси указывал в нищую, а маскировал это тем, что web-клиент
    // ходит по абсолютному VITE_API_URL и прокси в обходе.
    proxy: {
      '/api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3100',
        ws: true,
      },
    },
  },
});