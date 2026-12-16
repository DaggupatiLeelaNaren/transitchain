import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  // Vercel serves the app from the domain root; GitHub Pages uses /transitchain/.
  base: process.env.VITE_BASE_PATH || '/',

  server: {
    port: 5173,
    host: '127.0.0.1'
  },

  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
