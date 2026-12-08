// Build and test config for the Admin Desk. The app is served by the game server under /admin/ (see server/adminAppRoutes.js),
// so every asset URL starts with /admin/. During local Vite development the same-origin API paths are proxied
// to a running game server at ADMIN_API_TARGET.
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const apiTarget = process.env.ADMIN_API_TARGET || 'http://127.0.0.1:3000';

export default defineConfig({
  base: '/admin/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5174,
    proxy: {
      '^/admin/ops/': { target: apiTarget, changeOrigin: false },
      '^/admin/ai/': { target: apiTarget, changeOrigin: false },
      '^/admin/analytics/': { target: apiTarget, changeOrigin: false },
      '/account': { target: apiTarget, changeOrigin: false },
      '^/favicon\\.svg$': { target: apiTarget, changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
