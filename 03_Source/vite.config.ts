import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5199, strictPort: true },
  test: { globals: true, environment: 'node' },
} as any);
