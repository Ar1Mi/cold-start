import { defineConfig } from 'vite';
// Относительный base: сборка работает и в корне домена, и в /repo/ на GitHub Pages.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1200 } });
