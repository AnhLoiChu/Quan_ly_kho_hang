import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Proxy /api sang backend để không phải cấu hình CORS/URL khi dev
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:5000' },
  },
});
