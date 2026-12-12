import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

/**
 * GitHub Pages build.
 *
 * The game runs without Electron in the browser and saves to localStorage.
 * Output goes to `site/` with stable file names. The repository root serves
 * `index.html`, which loads the bundle from `./site/`.
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'site',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      input: path.resolve(__dirname, 'app.html'),
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
});
