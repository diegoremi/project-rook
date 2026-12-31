import { defineConfig } from 'vitest/config';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, URL } from 'node:url';

// The editor keeps formatted JSON. Only the bundled maps need compact strings
// for JSON.parse in the browser, local simulation and room server.
function compactTiledMaps() {
  return {
    name: 'compact-tiled-maps',
    apply: 'build' as const,
    enforce: 'pre' as const,
    async load(id: string) {
      if (!/\/explore\/world\/[^/]+\.t[ms]j\?raw$/.test(id)) return;
      const json = await readFile(id.split('?')[0], 'utf8');
      const compact = JSON.stringify(JSON.parse(json));
      return `export default ${JSON.stringify(compact)};`;
    },
  };
}

export default defineConfig(({ mode }) => {
  const exploration = mode === 'explore' || mode === 'duo';
  const server = mode === 'inventory' || mode === 'room';
  return {
    plugins: [compactTiledMaps()],
    worker: { plugins: () => [compactTiledMaps()] },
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
