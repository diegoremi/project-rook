import type { PlayerView } from './duo';
import { heroes } from './equipment';
import './duo-panel.css';

type Status = 'solo' | 'waiting' | 'connected' | 'full' | 'unsupported';

const portraits = ['0 0', '100% 0', '0 84.25%', '100% 84.25%'];

export class DuoPanel {
  private root = document.createElement('aside');
  private last = '';
  private copy?: HTMLButtonElement;
  private manual?: HTMLInputElement;

  constructor(
    actions: { follow: () => void; auto: () => void; support: () => void },
    private readonly online?: { invitation?: string },
  ) {
    const root = this.root;
    root.id = 'duo';
    root.className = 'plaque';
    root.hidden = true;
    root.setAttribute('aria-label', 'Dúo local');
    root.innerHTML = `
      <a target="_blank" rel="noopener" title="Jugar en dúo en otra pestaña del mismo navegador">
        <svg viewBox="0 0 24 18" aria-hidden="true" shape-rendering="crispEdges">
          <path fill="#ce935d" d="M15 2h6v2h1v4h-2v2h-4V8h-2V4h1zm2 10h5v2h2v3h-7z"/>
          <path fill="currentColor" d="M5 1h6v2h1v5h-2v2H6V8H4V3h1zM3 12h10v2h2v3H1v-3h2z"/>
        </svg>Abrir dúo
      </a>
      <span role="status"></span>
      <div class="duo-member">
        <button type="button" class="duo-ally">
          <i class="portrait" aria-hidden="true"></i>
          <span class="duo-details">
            <span class="duo-name"><b></b><small></small></span>
            <span class="meter"><b></b></span>
          </span>
          <span class="duo-shield">
            <svg viewBox="0 0 16 18" aria-hidden="true" shape-rendering="crispEdges">
              <path fill="currentColor" d="M1 2h4V1h6v1h4v9h-2v3h-2v2H9v1H7v-1H5v-2H3v-3H1z"/>
              <path fill="#8f5729" d="M8 3h2v1h3v6h-2v3H9v1H8z"/>
            </svg>
            <b></b>
          </span>
        </button>
        <div class="duo-actions">
          <button type="button" aria-keyshortcuts="P" title="Seguir al compañero, incluso por la escalera (P)">Seguir <kbd>P</kbd></button>
          <button type="button" aria-keyshortcuts="J" title="Repetir el ataque básico contra el dragón elegido (J)">Autoataque <kbd>J</kbd></button>
        </div>
      </div>`;
    root.querySelector('a')!.href = location.origin + location.pathname;
    const [ally, follow, auto] = root.querySelectorAll('button');
    ally.onclick = actions.support;
    follow.onclick = actions.follow;
    auto.onclick = actions.auto;
    if (online) {
      root.setAttribute('aria-label', 'Dúo en línea');
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'rook-invite';
      copy.textContent = 'Copiar invitación';
      copy.setAttribute('aria-live', 'polite');
      const manual = document.createElement('input');
      manual.readOnly = true;
      manual.hidden = true;
      manual.setAttribute('aria-label', 'Enlace de invitación');
      manual.onclick = () => manual.select();
      manual.onblur = () => {
        manual.hidden = true;
      };
      manual.onkeydown = (event) => {
        event.stopPropagation();
        if (event.key === 'Escape') copy.focus();
      };
      copy.onclick = async () => {
        const link = online.invitation;
        if (!link) return;
        // Some embedded browsers report success but don't expose a system clipboard.
        manual.value = link;
        manual.hidden = false;
        try {
          await navigator.clipboard.writeText(link);
          copy.textContent = 'Enlace copiado';
          window.setTimeout(() => {
            copy.textContent = 'Copiar invitación';
            if (document.activeElement !== manual) manual.hidden = true;
          }, 2200);
        } catch {
          if (online.invitation !== link) return;
          copy.textContent = 'Copia este enlace';
          manual.select();
        }
      };
      this.copy = copy;
      this.manual = manual;
      root.append(copy, manual);
    }
    document.querySelector('header')!.append(root);
  }

  update(
    peer: PlayerView | undefined,
    below: boolean,
    priest: boolean,
    selected: boolean,
    following: boolean,
    auto: boolean,
    state: Status,
  ) {
    const root = this.root;
    const { hero } = peer ?? {};
    const key = `${!!this.online?.invitation}-${state}-${below}-${priest}-${selected}-${following}-${auto}-${peer?.selected}-${peer?.below}-${hero?.hp}-${hero?.maxHp}-${hero?.absorb}`;
    if (key === this.last) return;
    this.last = key;
    root.hidden = state === 'solo' || (state === 'connected' && !peer);
    if (root.hidden) return;
    root.querySelector('a')!.hidden = !!this.online || state !== 'waiting';
    if (this.copy && this.manual) {
      this.copy.hidden = state !== 'waiting' || !this.online?.invitation;
      if (this.copy.hidden) {
        this.manual.hidden = true;
        this.manual.value = '';
      }
    }
    root.querySelector<HTMLElement>('.duo-member')!.hidden = state !== 'connected';
    const status = root.querySelector<HTMLElement>('[role=status]')!;
    status.hidden = state !== 'full' && state !== 'unsupported';
    if (!status.hidden) {
      status.textContent = state === 'full' ? 'Dúo completo' : 'Modo individual';
      status.title =
        state === 'full'
          ? 'Ya hay dos pestañas en el dúo. Esta partida es individual.'
          : 'Este navegador no admite el dúo entre pestañas.';
    }
    if (state === 'waiting' && this.online && !this.online.invitation) {
      status.hidden = false;
      status.textContent = 'Esperando a tu compañero';
    }
    if (state !== 'connected' || !peer) return;
    const [ally, follow, attack] = root.querySelectorAll('button');
    const name = heroes[peer.selected];
    const { hp, maxHp, absorb } = peer.hero;
    ally.disabled = !priest || below !== peer.below;
    ally.title = ally.disabled ? 'Compañero de dúo' : 'Seleccionar para Sanación y Barrera';
    ally.setAttribute('aria-pressed', String(selected && !ally.disabled));
    ally.querySelector<HTMLElement>('.portrait')!.style.backgroundPosition =
      portraits[peer.selected];
    ally.querySelector('.duo-name b')!.textContent = name;
    const floor = peer.below ? 'Cavernas' : 'Havenreach';
    ally.querySelector('small')!.textContent = floor;
    ally.setAttribute(
      'aria-label',
      `${name} en ${floor}, ${hp} de ${maxHp} de vida` + (absorb ? `, escudo de ${absorb}` : ''),
    );
    const meter = ally.querySelector<HTMLElement>('.meter')!;
    meter.style.setProperty('--fill', (100 * hp) / maxHp + '%');
    meter.querySelector('b')!.textContent = hp + ' / ' + maxHp;
    const shield = ally.querySelector<HTMLElement>('.duo-shield')!;
    shield.hidden = !absorb;
    shield.querySelector('b')!.textContent = String(absorb);
    follow.setAttribute('aria-pressed', String(following));
    attack.hidden = !below;
    attack.setAttribute('aria-pressed', String(auto));
  }

  dispose() {
    this.root.remove();
  }
}
