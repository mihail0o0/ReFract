import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { benchApi } from './server/plugin';

export default defineConfig({
  plugins: [benchApi()],
  server: { port: 5173, watch: { ignored: ['**/feedback/**', '**/report/**', '**/profiles/**'] } },
  build: {
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html'), stage: resolve(__dirname, 'stage.html'), figma: resolve(__dirname, 'figma-stage.html') },
    },
  },
});
