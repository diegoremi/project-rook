import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => ({
  publicDir: mode === 'explore' || mode === 'inventory' ? false : 'public',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build:
    mode === 'inventory'
      ? {
          ssr: 'src/explore/world-inventory.ts',
          outDir: 'dist/world',
        }
      : {
          chunkSizeWarningLimit: 1600,
          rollupOptions: {
            input: mode === 'explore' ? ['index.html'] : ['index.html', 'online.html'],
            output: {
              manualChunks: {
                phaser: ['phaser'],
                ...(mode === 'explore' ? {} : { signalr: ['@microsoft/signalr'] }),
              },
            },
          },
        },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
}));
