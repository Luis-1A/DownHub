import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      allowedHosts: true as const,
      // HMR pode ser desligado via DISABLE_HMR.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Sem watch quando DISABLE_HMR=true, pra economizar CPU.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
