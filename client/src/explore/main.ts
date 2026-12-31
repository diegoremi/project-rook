import Phaser from 'phaser';
import { Exploration } from './scene';

import { InventoryStore } from './inventory-store';
import { DuoClient } from './duo-client';
import { lairs } from './havenreach';

async function launch() {
  if (import.meta.env.MODE === 'duo') {
    const { openLobby } = await import('./online-lobby');
    openLobby((room) => start(room.store, room));
    return;
  }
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
  const respawns = lairs.map((_, i) => {
    try {
      return Number(localStorage.getItem('project-rook.respawn.' + i)) - Date.now();
    } catch {
      return 0;
    }
  });
  const duo = await new DuoClient().open(respawns);
  start(store, duo);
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
