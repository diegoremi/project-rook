import { MAX_ZOOM, MIN_ZOOM, readZoom, saveZoom, ZOOM_STEP } from './zoom';
import { HOTKEYS } from './spellbar';
import { WalkingKeys, vectorFor } from './controls';
import type { Motion, Tile } from './motion';

export class Hud {
  public selected = 0;
  public grid = false;
  private percent = readZoom();
  private zoomOut = document.querySelector<HTMLButtonElement>('#zoom-out')!;
  private zoomIn = document.querySelector<HTMLButtonElement>('#zoom-in')!;
  private zoomReset = document.querySelector<HTMLButtonElement>('#zoom-reset')!;
  private cave = false;
  private zone = document.querySelector<HTMLElement>('#zone')!;
  private paths = document.querySelector<HTMLElement>('#paths')!;
  private backpack = document.querySelector<HTMLButtonElement>('#backpack')!;
  private sides = ['west', 'east'].map((id) => {
    const button = document.getElementById(id) as HTMLButtonElement;
    const badge = document.createElement('small');
    badge.setAttribute('aria-hidden', 'true');
    return { button, badge, span: button.querySelector('span')!, label: '' };
  });
  private keys: WalkingKeys;
  private location = document.querySelector<HTMLButtonElement>('#location')!;
  private coords = document.querySelector<HTMLElement>('#position')!;
  private guide = document.querySelector<HTMLDialogElement>('#guide')!;
  private portraits = document.querySelectorAll<HTMLButtonElement>('#heroes button');
  private last?: Tile;
  private events = new AbortController();
  private controls = Array.from(
    document.querySelectorAll<HTMLElement>(
      '#location, #paths, .tools, #comms, #comms-panel, #duo, #dock, #support, #notice, #buff',
    ),
  );
  private bounds?: DOMRect[];
  private observer?: ResizeObserver;

  constructor(
    motion: Motion,
    private actions?: {
      cast: (i: number) => void;
      select: (index: number) => void;
      cancel: () => void;
      stairs: () => void;
      talk?: () => void;
      trades?: () => void;
      backpack: () => void;
      dragon: (index: number) => void;
      support?: (recipient: 'self' | 'partner' | 'toggle') => void;
      steer?: (x: number, y: number) => void;
      follow?: () => void;
      auto?: () => void;
      zoom?: () => void;
      monitor?: () => void;
    },
  ) {
    this.keys = this.walking(motion);
    const { signal } = this.events;
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.invalidateBounds());
      for (const control of this.controls) this.observer.observe(control);
    }
    this.renderZoom();
    this.zoomOut.addEventListener('click', () => this.setZoom(this.percent - ZOOM_STEP), {
      signal,
    });
    this.zoomIn.addEventListener('click', () => this.setZoom(this.percent + ZOOM_STEP), { signal });
    this.zoomReset.addEventListener('click', () => this.setZoom(100), { signal });
    document
      .getElementById('performance-toggle')
      ?.addEventListener('click', () => this.actions?.monitor?.(), { signal });
    this.backpack.addEventListener('click', () => this.actions?.backpack(), { signal });
    for (const recipient of ['self', 'partner'] as const) {
      document
        .getElementById('support-' + recipient)!
        .addEventListener('click', () => this.actions?.support?.(recipient), { signal });
    }
    this.paths
      .querySelector('#up')!
      .addEventListener('click', () => this.actions?.stairs(), { signal });
    this.sides.forEach(({ button }, i) =>
      button.addEventListener('click', () => this.actions?.dragon(i), { signal }),
    );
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
        if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
        if (e.code === 'F3' && this.actions?.monitor) {
          e.preventDefault();
          if (!e.repeat) this.actions.monitor();
          return;
        }
        if (e.code === 'KeyH' || e.key === '?') {
          if (!e.repeat) this.toggleHelp();
          return;
        }
        const zoomIn = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
        const zoomOut = e.key === '-' || e.code === 'NumpadSubtract';
        if (zoomIn || zoomOut || e.key === '0') {
          e.preventDefault();
          if (!e.repeat)
            this.setZoom(e.key === '0' ? 100 : this.percent + (zoomIn ? ZOOM_STEP : -ZOOM_STEP));
          return;
        }
        if (this.paused) return;
        const slot = HOTKEYS.indexOf(e.code);
        if (slot >= 0) {
          e.preventDefault();
          if (!e.repeat) this.actions?.cast(slot);
          return;
        }
        if (vectorFor(e.code)) {
          if (!this.actions?.steer) this.actions?.cancel();
          e.preventDefault();
          if (!e.repeat) this.keys.press(e.code);
          return;
        }
        if (e.repeat) return;
        if (e.code === 'KeyX') this.actions?.support?.('toggle');
        if (e.code === 'KeyP') this.actions?.follow?.();
        if (e.code === 'KeyJ') this.actions?.auto?.();
        if (/^Digit[1-4]$/.test(e.code)) this.choose(Number(e.code[5]) - 1);
        if (e.code === 'KeyB') this.actions?.backpack();
        if (e.code === 'KeyO') this.actions?.trades?.();
        if (e.code === 'KeyN') this.actions?.talk?.();
        if (e.code === 'KeyV') this.actions?.stairs();
        if (e.code === 'KeyG') this.toggleGrid();
        if (e.code === 'KeyF' && !expand.hidden) expand.click();
        if (e.code === 'Escape' || e.code === 'Numpad5') this.stop();
      },
      { signal },
    );
    window.addEventListener('keyup', (e) => this.keys.release(e.code), { signal });
    const blur = () => (this.actions?.steer ? this.keys.releaseAll() : this.stop());
    window.addEventListener('blur', blur, { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) blur();
      },
      { signal },
    );
    this.update(motion.tile);
  }

  get zoom() {
    return this.percent;
  }

  // The invitation, party panel and spell tray can change size independently.
  // Share one layout measurement between dragons until the HUD changes.
  get controlBounds() {
    if (!this.observer) this.invalidateBounds();
    return (this.bounds ??= this.controls
      .map((control) => control.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height));
  }

  invalidateBounds() {
    this.bounds = undefined;
  }

  private setZoom(value: number) {
    if (value === this.percent || value < MIN_ZOOM || value > MAX_ZOOM) return;
    this.percent = value;
    this.renderZoom();
    saveZoom(value);
    this.actions?.zoom?.();
  }

  private renderZoom() {
    this.zoomOut.disabled = this.percent === MIN_ZOOM;
    this.zoomIn.disabled = this.percent === MAX_ZOOM;
    this.zoomReset.textContent = this.percent + ' %';
    this.zoomReset.setAttribute('aria-label', 'Zoom ' + this.percent + ' %. Restablecer al 100 %');
  }

  private walking(motion: Motion) {
    const steer = this.actions?.steer;
    return new WalkingKeys(
      steer
        ? {
            get moving() {
              return motion.moving;
            },
            steer,
            stop: () => steer(0, 0),
          }
        : motion,
    );
  }

  public setFloor(motion: Motion, cave: boolean) {
    this.keys.clear();
    this.keys = this.walking(motion);
    this.last = undefined;
    this.cave = cave;
    this.invalidateBounds();
    this.zone.textContent = cave ? 'Cavernas' : 'Havenreach';
    this.paths.hidden = !cave;
    if (!cave) this.sides.forEach((_, index) => this.route(index, 0, false));
    document.body.dataset.floor = cave ? 'cave' : 'surface';
    this.update(motion.tile);
  }

  public inventory(opened: boolean) {
    if (this.backpack.getAttribute('aria-expanded') !== String(opened))
      this.backpack.setAttribute('aria-expanded', String(opened));
  }

  public route(index: number, remaining: number, loot: boolean, aggro?: 'self' | 'ally') {
    const seconds = Math.ceil(remaining / 1000);
    const label = seconds ? (loot ? 'Botín · ' : '') + seconds + ' s' : index ? 'Magno' : 'Dragón';
    const side = this.sides[index];
    const { button, badge } = side;
    const focus = seconds ? undefined : aggro;
    if (side.label === label && button.dataset.aggro === focus) return;
    side.label = label;
    side.span.textContent = label;
    const name = index ? 'dragón magno' : 'dragón';
    button.disabled = seconds > 0 && !loot;
    const title = seconds
      ? (loot ? 'Abrir el botín del ' + name + '. ' : '') + 'Reaparición en ' + seconds + ' s'
      : 'Atacar al ' + name;
    button.setAttribute('aria-label', title);
    if (focus) {
      const description = focus === 'self' ? 'Te persigue.' : 'Persigue a tu aliado.';
      button.dataset.aggro = focus;
      button.title = title + '. ' + description;
      button.setAttribute('aria-description', description);
      badge.textContent = focus === 'self' ? 'Tú' : 'Aliado';
      button.append(badge);
    } else {
      button.title = title;
      button.removeAttribute('aria-description');
      delete button.dataset.aggro;
      badge.remove();
    }
  }

  public get paused(): boolean {
    return this.guide.open;
  }
  public stop(): void {
    this.keys.clear();
    this.actions?.cancel();
  }
  public dispose(): void {
    this.stop();
    this.events.abort();
    this.observer?.disconnect();
    this.sides.forEach((_, index) => this.route(index, 0, false));
  }

  public update(tile: Tile): void {
    if (this.last?.x === tile.x && this.last.y === tile.y) return;
    this.last = tile;
    this.coords.textContent = 'X ' + tile.x + '  Y ' + tile.y + (this.cave ? '  Z -1' : '  Z 0');
  }

  private choose(index: number): void {
    if (index === this.selected) return;
    this.stop();
    if (this.portraits[this.selected] === document.activeElement) {
      this.portraits[index].focus({ preventScroll: true });
    }
    this.reflect(index);
    this.actions?.select(index);
  }

  reflect(index: number) {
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
    else {
      this.guide.showModal();
      this.guide.querySelector('dl')!.scrollTop = 0;
    }
  }
}
