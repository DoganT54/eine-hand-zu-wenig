import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    // Phaser ist groß. Das ist bekannt und kein Fehler.
    chunkSizeWarningLimit: 2000,
  },
});
