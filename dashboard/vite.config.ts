import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The scoring code is shared with the RemNote plugin: ../src/lib/analysis.ts has no imports.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@analysis': fileURLToPath(new URL('../src/lib/analysis.ts', import.meta.url)) },
  },
  server: {
    port: 5173,
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://127.0.0.1:4000' },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
