import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 3100,
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:8101',
      '/health': 'http://127.0.0.1:8101',
    },
  },
});
