import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // The charting library is roughly half the bundle and changes far
        // less often than the app code, so it gets its own long-lived chunk
        // instead of being invalidated by every application change.
        manualChunks: {
          charts: ['recharts'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  server: {
    port: 5173,
    // The browser talks to the dev server, which forwards /api to Express.
    // Same-origin requests in development means no CORS preflight to debug
    // and no API URL to configure before the app will run.
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET ?? 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
});
