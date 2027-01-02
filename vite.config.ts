import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // The API sends no CORS headers, so the browser calls this server and it forwards to the API.
    proxy: {
      '/api': { target: 'https://pulse-api.sparkprosalon.com', changeOrigin: true },
    },
  },
});
