import Phaser from 'phaser';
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

let game: Phaser.Game | undefined;

// Keep scene inspection available in development without publishing clients or tokens.
if (import.meta.env.DEV) {
  Object.defineProperty(window, '__game', { configurable: true, get: () => game });
}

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
  game?.destroy(true);
  game = undefined;
  requireElement('game-screen').style.display = 'none';
  requireElement('vertical-slice-launcher').style.display = 'flex';
}

function startGame(width: number, height: number, scene: Phaser.Types.Core.GameConfig['scene']) {
  game?.destroy(true);
  requireElement('game-screen').style.display = 'block';
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game-container',
    width,
    height,
    backgroundColor: '#0d1117',
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    scene,
  });
  return game;
}

function enterVerticalSlice(): void {
  document.body.classList.add('vertical-slice-mode');
  const slice = startGame(VERTICAL_SLICE_WIDTH, VERTICAL_SLICE_HEIGHT, [
    VerticalSliceBootScene,
    VerticalSliceScene,
  ]);
  slice.events.once('ready', () => {
    slice.scene.getScene('VerticalSliceScene')?.events.once('vertical-slice-exit', exitVerticalSlice);
  });
}

function showCharacterPanel(account: AccountInfo): void {
  authPanel.hide();
  requireElement('game-screen').style.display = 'none';
  requireElement('vertical-slice-launcher').style.display = 'none';
  document.body.classList.remove('vertical-slice-mode');

  const panelRoot = requireElement('character-panel');
  panelRoot.style.display = 'flex';
  const characterPanel = new CharacterPanel(panelRoot, authClient, account, {
    onCharacterSelected: (character) => {
      enterWorld(account, character);
    },
    onLogout: () => {
      void authClient.logout(account.token).finally(() => {
        sessionStore.clear();
        panelRoot.style.display = 'none';
        authPanel.show();
      });
    },
  });
  void characterPanel.mount();
}

function enterWorld(account: AccountInfo, character: CharacterSummary): void {
  requireElement('character-panel').style.display = 'none';
  requireElement('vertical-slice-launcher').style.display = 'none';
  document.body.classList.remove('vertical-slice-mode');

  const world = startGame(GAME_WIDTH, GAME_HEIGHT, [BootScene, GameScene]);
  world.registry.set('connectionManager', connectionManager);
  world.registry.set('account', account);
  world.registry.set('character', character);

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
