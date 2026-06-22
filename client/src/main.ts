import Phaser from 'phaser';
import { HubConnectionBuilder } from '@microsoft/signalr';
import { AuthClient } from './networking/auth-client';
import { ConnectionManager } from './networking/connection-manager';
import { SessionStore } from './networking/session-store';
import type { AccountInfo, CharacterSummary } from './networking/contracts';
import { GameScene } from './game/scenes/game-scene';
import { BootScene } from './game/scenes/boot-scene';
import { VerticalSliceBootScene } from './game/scenes/VerticalSliceBootScene';
import { VerticalSliceScene } from './game/scenes/VerticalSliceScene';
import { AuthPanel } from './ui/auth-panel';
import { CharacterPanel } from './ui/character-panel';
import {
  type ConnectionState,
  getConnectionStatusLabel,
} from './ui/connection-status';

const GAME_WIDTH = 800;
const GAME_HEIGHT = 600;
const VERTICAL_SLICE_WIDTH = 480;
const VERTICAL_SLICE_HEIGHT = 360;

const authClient = new AuthClient();
const sessionStore = new SessionStore();

const connectionManager = new ConnectionManager({
  onStateChange: renderStatus,
});

let game: Phaser.Game | null = null;
let characterPanel: CharacterPanel | null = null;

declare global {
  interface Window {
    __connectionManager: typeof connectionManager;
    __game: Phaser.Game | undefined;
    __HubConnectionBuilder: typeof HubConnectionBuilder;
    __authClient: AuthClient;
  }
}

window.__connectionManager = connectionManager;
window.__HubConnectionBuilder = HubConnectionBuilder;
window.__authClient = authClient;

window.addEventListener('beforeunload', () => {
  void connectionManager.stopAsync();
});

const authPanel = new AuthPanel(
  requireElement('auth-panel'),
  authClient,
  {
    onAuthenticated: (account) => {
      sessionStore.save({ account });
      showCharacterPanel(account);
    },
  },
);
authPanel.mount();

wireVerticalSliceLauncher();

const stored = sessionStore.load();
if (stored) {
  showCharacterPanel(stored.account);
}

function wireVerticalSliceLauncher(): void {
  const openButton = requireElement<HTMLButtonElement>('auth-vertical-slice');
  const launcher = requireElement('vertical-slice-launcher');
  const start = requireElement<HTMLButtonElement>('vertical-slice-start');
  const back = requireElement<HTMLButtonElement>('vertical-slice-back');

  openButton.addEventListener('click', () => {
    authPanel.hide();
    launcher.style.display = 'flex';
  });

  start.addEventListener('click', () => {
    launcher.style.display = 'none';
    enterVerticalSlice();
  });

  back.addEventListener('click', () => {
    exitVerticalSlice();
    launcher.style.display = 'none';
    authPanel.show();
  });
}

function exitVerticalSlice(): void {
  document.body.classList.remove('vertical-slice-mode');
  if (game) {
    game.destroy(true);
    game = null;
    window.__game = undefined;
  }
  const gameScreen = requireElement('game-screen');
  gameScreen.style.display = 'none';
  const launcher = requireElement('vertical-slice-launcher');
  launcher.style.display = 'flex';
}

function enterVerticalSlice(): void {
  const gameScreen = requireElement('game-screen');
  gameScreen.style.display = 'block';

  if (game) {
    game.destroy(true);
    game = null;
  }

  document.body.classList.add('vertical-slice-mode');

  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    width: VERTICAL_SLICE_WIDTH,
    height: VERTICAL_SLICE_HEIGHT,
    backgroundColor: '#0d1117',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scene: [VerticalSliceBootScene, VerticalSliceScene],
  });
  game.events.once('ready', () => {
    const scene = game?.scene.getScene('VerticalSliceScene');
    if (scene) {
      scene.events.once('vertical-slice-exit', () => exitVerticalSlice());
    }
  });
  window.__game = game;
}

function showCharacterPanel(account: AccountInfo): void {
  authPanel.hide();
  document.getElementById('game-screen')!.style.display = 'none';
  document.getElementById('vertical-slice-launcher')!.style.display = 'none';
  document.body.classList.remove('vertical-slice-mode');

  const panelRoot = requireElement('character-panel');
  panelRoot.style.display = 'flex';
  characterPanel = new CharacterPanel(panelRoot, authClient, account, {
    onCharacterSelected: (character) => {
      enterWorld(account, character);
    },
    onLogout: () => {
      void authClient.logout(account.token).finally(() => {
        sessionStore.clear();
        panelRoot.style.display = 'none';
        characterPanel = null;
        authPanel.show();
      });
    },
  });
  void characterPanel.mount();
}

function enterWorld(account: AccountInfo, character: CharacterSummary): void {
  document.getElementById('character-panel')!.style.display = 'none';
  document.getElementById('vertical-slice-launcher')!.style.display = 'none';
  const gameScreen = requireElement('game-screen');
  gameScreen.style.display = 'block';

  if (game) {
    game.destroy(true);
    game = null;
  }

  document.body.classList.remove('vertical-slice-mode');

  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: '#0d1117',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scene: [BootScene, GameScene],
  });
  game.registry.set('connectionManager', connectionManager);
  game.registry.set('account', account);
  game.registry.set('character', character);
  window.__game = game;

  connectionManager.setAccessToken(account.token);
  void connectionManager.startAsync();
}

function renderStatus(state: ConnectionState): void {
  const statusEl = document.getElementById('connection-status');
  if (!statusEl) {
    return;
  }

  const { text, cssClass } = getConnectionStatusLabel(state);
  const labelEl = statusEl.querySelector('.status__label');
  if (labelEl) {
    labelEl.textContent = text;
  }

  statusEl.className = `status ${cssClass}`;
}

function requireElement<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing #${id} in DOM.`);
  }
  return el as T;
}
