import { villagers, type VillagerId } from './villagers';
import './villager-panel.css';

const topics = ['topic1', 'topic2', 'topic3'] as const;
interface Actions {
  choose: (action: (typeof topics)[number] | 'bye') => void;
  close: () => void;
  replay: () => void;
  mute: (muted: boolean) => void;
}

export class VillagerPanel {
  private readonly panel = document.createElement('dialog');
  private readonly events = new AbortController();
  private readonly subtitle: HTMLElement;
  private readonly buttons: HTMLButtonElement[];
  private readonly mute: HTMLButtonElement;
  private readonly replay: HTMLButtonElement;

  constructor(
    private readonly actions: Actions,
    muted: boolean,
  ) {
    const panel = this.panel;
    panel.id = 'villager-panel';
    panel.setAttribute('aria-labelledby', 'villager-name');
    panel.setAttribute('aria-describedby', 'villager-line');
    panel.innerHTML = `
      <div class="plaque">
        <div class="villager-heading">
          <span class="villager-bust" aria-hidden="true"></span>
          <div class="villager-identity">
            <h2 id="villager-name"></h2>
            <span id="villager-title"></span>
          </div>
          <button type="button" id="villager-replay" aria-label="Repetir frase" title="Repetir frase">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/></svg>
          </button>
          <button type="button" id="villager-mute" aria-label="Silenciar voces de los habitantes">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 9h4l5-5v16l-5-5H3z"/>
              <path class="villager-wave" d="M16 9q3 3 0 6m3-9q6 6 0 12"/>
              <path class="villager-cross" d="m16 9 6 6m-6 0 6-6"/>
            </svg>
          </button>
          <button type="button" id="villager-close" aria-label="Cerrar conversación" title="Cerrar (Esc)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg>
          </button>
        </div>
        <p id="villager-line" aria-live="polite" aria-atomic="true"></p>
        <div class="villager-choices">
          ${topics.map((topic) => `<button type="button" id="villager-${topic}"></button>`).join('')}
          <button type="button" id="villager-bye">Despedirme</button>
        </div>
      </div>`;
    document.body.append(panel);
    this.subtitle = panel.querySelector('#villager-line')!;
    this.replay = panel.querySelector('#villager-replay')!;
    this.mute = panel.querySelector('#villager-mute')!;
    this.buttons = topics.map((topic) => {
      const button = panel.querySelector<HTMLButtonElement>('#villager-' + topic)!;
      button.onclick = () => actions.choose(topic);
      return button;
    });
    this.replay.onclick = () => actions.replay();
    this.setMuted(muted);
    this.mute.onclick = () => {
      muted = !muted;
      this.setMuted(muted);
      actions.mute(muted);
    };
    panel.querySelector<HTMLButtonElement>('#villager-bye')!.onclick = () => actions.choose('bye');
    panel.querySelector<HTMLButtonElement>('#villager-close')!.onclick = () => this.dismiss();
    panel.onclick = (event) => {
      if (event.target === panel) this.dismiss();
    };
    panel.oncancel = (event) => {
      event.preventDefault();
      this.dismiss();
    };
    // Keep native Tab and button activation. Let keyup reach held movement and voice controls.
    window.addEventListener(
      'keydown',
      (e) => {
        if (!panel.open) return;
        e.stopImmediatePropagation();
        if (e.code === 'Escape') {
          e.preventDefault();
          this.dismiss();
        }
      },
      { signal: this.events.signal, capture: true },
    );
  }

  private setMuted(value: boolean) {
    this.mute.setAttribute('aria-pressed', String(value));
    this.mute.title = value
      ? 'Activar voces de los habitantes'
      : 'Silenciar voces de los habitantes';
    this.replay.disabled = value;
  }

  get opened() {
    return this.panel.open;
  }

  show(id: VillagerId, text: string) {
    const { panel } = this;
    if (panel.dataset.speaker !== id) {
      const row = villagers.findIndex((v) => v.id === id);
      const speaker = villagers[row];
      panel.dataset.speaker = id;
      panel.style.setProperty('--villager-row', String(row));
      panel.querySelector('#villager-name')!.textContent = speaker.name;
      panel.querySelector('#villager-title')!.textContent = speaker.title;
      this.buttons.forEach((button, i) => {
        button.textContent = speaker.topics[i];
      });
    }
    this.subtitle.textContent = text;
    if (!panel.open) {
      panel.showModal();
      this.buttons[0].focus({ preventScroll: true });
    }
  }

  private dismiss() {
    if (!this.opened) return;
    this.hide();
    this.actions.close();
  }

  hide() {
    if (this.opened) this.panel.close();
    this.subtitle.textContent = '';
  }

  dispose() {
    this.hide();
    this.events.abort();
    this.panel.remove();
  }
}
