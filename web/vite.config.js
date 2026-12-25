import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // npm run dev shows changes as you type; it needs python3 server.py running for the API
  server: { proxy: { '/api': 'http://localhost:8000' } },
});
