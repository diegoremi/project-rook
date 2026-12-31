import Phaser from 'phaser';
import { Exploration } from './scene';

import { InventoryStore } from './inventory-store';
import type { DuoClient } from './duo-client';

async function launch() {
  if (import.meta.env.MODE === 'duo') {
    const { openLobby } = await import('./online-lobby');
    openLobby((room) => start(room.store, room));
  } else {
    const { LocalDuo } = await import('./local-duo');
    let store: InventoryStore;
    try {
      store = await InventoryStore.open();
    } catch {
      const loading = document.querySelector<HTMLElement>('#loading')!;
      loading.textContent = 'No se pudo abrir el inventario de Havenreach.';
      const retry = document.createElement('button');
      retry.textContent = 'Reintentar';
      retry.onclick = () => location.reload();
      loading.append(retry);
      return;
    }
    const duo = await new LocalDuo().open();
    start(store, duo);
  }
}

function start(store: InventoryStore, duo: DuoClient) {
  new Phaser.Game({
    type: Phaser.CANVAS,
    parent: 'world',
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    backgroundColor: '#161b19',
    // A slow display must not stretch a 200 ms step across many seconds.
    fps: { smoothStep: false, forceSetTimeOut: true, target: 60 },
    pixelArt: true,
    antialias: false,
    audio: { noAudio: true },
    input: { keyboard: false },
    scene: [new Exploration(store, duo)],
    banner: false,
  });
}
void launch();
