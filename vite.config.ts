import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react-swc';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
    host: true,
    proxy: {
      '/api/bible': {
        target: 'https://bolls.life',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/bible/, ''),
      },
      '/api/scribera': {
        target: 'https://firestore.googleapis.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/scribera/, ''),
      },
    },
  },
  preview: {
    port: 5174,
    host: true,
    proxy: {
      '/api/bible': {
        target: 'https://bolls.life',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/bible/, ''),
      },
      '/api/scribera': {
        target: 'https://firestore.googleapis.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/scribera/, ''),
      },
    },
  },
});
