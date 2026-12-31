import { WalkingKeys, vectorFor } from './controls';
import type { Motion, Tile } from './motion';

export class Hud {
  public selected = 0;
  public grid = false;
  private keys: WalkingKeys;
  private location = document.querySelector<HTMLButtonElement>('#location')!;
  private coords = document.querySelector<HTMLElement>('#position')!;
  private guide = document.querySelector<HTMLDialogElement>('#guide')!;
  private portraits = document.querySelectorAll<HTMLButtonElement>('#heroes button');
  private last?: Tile;
  private events = new AbortController();

  constructor(motion: Motion) {
    this.keys = new WalkingKeys(motion);
    const { signal } = this.events;
    const expand = document.querySelector<HTMLButtonElement>('#expand')!;
    const help = document.querySelector<HTMLButtonElement>('#help')!;
    this.portraits.forEach((button, index) =>
      button.addEventListener('click', () => this.choose(index), { signal }),
    );
    this.location.addEventListener('click', () => this.toggleGrid(), { signal });
    help.addEventListener('click', () => this.toggleHelp(), { signal });
    expand.hidden = !document.fullscreenEnabled;
    expand.addEventListener(
      'click',
      async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen();
          else await document.documentElement.requestFullscreen();
        } catch {
          // A parent webview may deny fullscreen even if the browser supports it.
          expand.hidden = true;
        }
      },
      { signal },
    );
    document.addEventListener(
      'fullscreenchange',
      () => {
        expand.title = document.fullscreenElement
          ? 'Salir de pantalla completa (F)'
          : 'Pantalla completa (F)';
        expand.setAttribute('aria-label', expand.title);
      },
      { signal },
    );
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.code === 'KeyH' || e.key === '?') {
          if (!e.repeat) this.toggleHelp();
          return;
        }
        if (this.paused) return;
        if (vectorFor(e.code)) {
          e.preventDefault();
          if (!e.repeat) this.keys.press(e.code);
          return;
        }
        if (e.repeat) return;
        if (/^Digit[1-4]$/.test(e.code)) this.choose(Number(e.code[5]) - 1);
        if (e.code === 'KeyG') this.toggleGrid();
        if (e.code === 'KeyF' && !expand.hidden) expand.click();
        if (e.code === 'Escape' || e.code === 'Numpad5') this.stop();
      },
      { signal },
    );
    window.addEventListener('keyup', (e) => this.keys.release(e.code), { signal });
    window.addEventListener('blur', () => this.stop(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.stop();
      },
      { signal },
    );
    this.update(motion.tile);
  }

  public get paused(): boolean {
    return this.guide.open;
  }
  public stop(): void {
    this.keys.clear();
  }
  public dispose(): void {
    this.stop();
    this.events.abort();
  }

  public update(tile: Tile): void {
    if (this.last === tile) return;
    this.last = tile;
    this.coords.textContent = 'X ' + tile.x + '  Y ' + tile.y + '  Z 0';
  }

  private choose(index: number): void {
    if (index === this.selected) return;
    this.stop();
    if (this.portraits[this.selected] === document.activeElement) {
      this.portraits[index].focus({ preventScroll: true });
    }
    this.selected = index;
    this.portraits.forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
  }

  private toggleGrid(): void {
    this.grid = !this.grid;
    this.location.setAttribute('aria-pressed', String(this.grid));
  }

  private toggleHelp(): void {
    this.stop();
    if (this.paused) this.guide.close();
    else this.guide.showModal();
  }
}
