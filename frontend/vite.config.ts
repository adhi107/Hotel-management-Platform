import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const backend = `127.0.0.1:${process.env.AURA_DEV_API_PORT || '8001'}`;

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': {
        target: `http://${backend}`,
        changeOrigin: true,
      },
      '/ws': {
        target: `ws://${backend}`,
        ws: true,
      },
    },
  },
});
