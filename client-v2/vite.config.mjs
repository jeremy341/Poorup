import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const absolute = path => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: absolute('.'),
  publicDir: false,
  base: '/client-v2-dist/',
  esbuild: { jsx: 'automatic' },
  build: {
    target: 'es2022',
    outDir: absolute('../public/client-v2-dist'),
    emptyOutDir: true,
    sourcemap: false,
    license: { fileName: 'THIRD_PARTY_LICENSES.md' },
    lib: { entry: absolute('./src/entry.tsx'), formats: ['es'] },
    // Vite's normal library mode leaves React's development NODE_ENV checks intact.
    minify: 'esbuild',
    rollupOptions: { output: { entryFileNames: 'entry.js' } },
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
});
