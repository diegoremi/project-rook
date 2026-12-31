import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ mode }) => {
  const exploration = mode === 'explore' || mode === 'duo';
  const server = mode === 'inventory' || mode === 'room';
  return {
    publicDir: exploration || server ? false : 'public',
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    build: server
      ? {
          ssr: mode === 'room' ? 'src/explore/room-worker.ts' : 'src/explore/world-inventory.ts',
          outDir: mode === 'room' ? 'dist/server' : 'dist/world',
        }
      : {
          outDir: mode === 'duo' ? 'dist/game' : 'dist',
          chunkSizeWarningLimit: 1600,
          rollupOptions: {
            input: exploration ? ['index.html'] : ['index.html', 'online.html'],
            output: {
              manualChunks: {
                phaser: ['phaser'],
                ...(exploration ? {} : { signalr: ['@microsoft/signalr'] }),
              },
            },
          },
        },
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.ts'],
      setupFiles: ['tests/setup.ts'],
    },
  };
});
