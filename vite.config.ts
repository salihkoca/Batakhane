/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  plugins: [react()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    // Kart çizimleri ayrı dosyada: site güncellense de tarayıcı önbelleğinde kalır.
    rollupOptions: { output: { manualChunks: (id) => (id.includes('@letele/playing-cards') ? 'kartlar' : undefined) } },
  },
  server: { proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true } } },
  test: { root: '.', include: ['test/**/*.test.ts'] },
});
