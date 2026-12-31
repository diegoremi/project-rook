import { chatRadii, VOICE_RADIUS, type ChatRange, type VoiceMode } from './comms';
import './comms-panel.css';

interface Actions {
  chat: (text: string, range: ChatRange) => void;
  mode: (mode: VoiceMode) => void;
  pressed: (active: boolean) => void;
  mute: (value: boolean) => void;
  muteChat: (value: boolean) => void;
  volume: (percent: number) => void;
  stop: () => void;
}

const modes: Record<VoiceMode, string> = {
  off: 'Voz desactivada',
  listen: 'Solo escuchar',
  push: 'Pulsar para hablar',
  auto: 'Detección de voz',
};

const mic =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/><path class="mic-off" d="M2 2l20 20"/></svg>';

/** The online duo's local conversation is ephemeral, including mutes and mic consent. */
export class CommsPanel {
  private readonly controls = document.createElement('div');
  private readonly panel = document.createElement('section');
  private readonly events = new AbortController();
  private readonly chat: HTMLButtonElement;
  private readonly voiceButton: HTMLButtonElement;
  private readonly badge: HTMLElement;
  private readonly log: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly selector: HTMLSelectElement;
  private readonly status: HTMLElement;
  private readonly hold: HTMLButtonElement;
  private unread = 0;
  private mode: VoiceMode = 'off';
  private pressing = false;

  constructor(
    private readonly actions: Actions,
    private voiceAvailable: boolean,
  ) {
    const { controls, panel } = this;
    controls.id = 'comms';
    controls.className = 'plaque';
    controls.innerHTML = `
      <button id="chat-toggle" type="button" aria-label="Chat local" aria-controls="comms-panel" aria-expanded="false" aria-keyshortcuts="Enter" title="Chat local (Enter)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v13H10l-5 4v-4H3zM7 9h10M7 13h6"/></svg>
        <span>Chat</span><b hidden></b>
      </button>
      <button id="voice-toggle" type="button" aria-controls="comms-panel" aria-expanded="false">${mic}<kbd hidden>M</kbd></button>`;
    document.querySelector('header')!.append(controls);
    this.chat = controls.querySelector('#chat-toggle')!;
    this.voiceButton = controls.querySelector('#voice-toggle')!;
    this.badge = controls.querySelector('b')!;

    panel.id = 'comms-panel';
    panel.className = 'plaque';
    panel.setAttribute('aria-label', 'Comunicación');
    panel.hidden = true;
    panel.innerHTML = `
      <div class="comms-tabs">
        <button id="comms-chat" type="button" aria-controls="chat-pane">Chat local</button>
        <button id="comms-voice" type="button" aria-controls="voice-pane">Voz cercana</button>
        <button id="comms-close" type="button" aria-label="Cerrar comunicación" title="Cerrar (Esc)">×</button>
      </div>
      <div id="chat-pane">
        <div role="log" aria-label="Mensajes cercanos" aria-live="polite"></div>
        <div class="comms-options">
          <select id="chat-range" aria-label="Alcance del mensaje">
            <option value="whisper">Susurrar · ${chatRadii.whisper} casillas</option>
            <option value="say" selected>Hablar · ${chatRadii.say} casillas</option>
            <option value="shout">Gritar · ${chatRadii.shout} casillas</option>
          </select>
          <button type="button" id="chat-mute" aria-pressed="false">Silenciar texto</button>
        </div>
        <form>
          <input id="chat-input" aria-label="Mensaje local" autocomplete="off" maxlength="200" placeholder="Escribe un mensaje…" enterkeyhint="send">
          <button type="submit">Enviar</button>
        </form>
      </div>
      <div id="voice-pane" hidden>
        <p>Voz en el mismo piso, hasta ${VOICE_RADIUS} casillas. El volumen baja con la distancia.</p>
        <label class="comms-options">Modo
          <select id="voice-mode" aria-describedby="mic-consent">
            ${Object.entries(modes)
              .map(([id, name]) => `<option value="${id}">${name}</option>`)
              .join('')}
          </select>
        </label>
        <p id="mic-consent">Para hablar necesitas el micrófono. Con la detección de voz, los sonidos de fondo también pueden transmitirse.</p>
        <div role="status"></div>
        <button id="voice-hold" type="button" aria-keyshortcuts="M" hidden>Mantén pulsado para hablar (M)</button>
        <div class="comms-options">
          <label>Volumen <input id="voice-volume" type="range" min="0" max="100" value="100"></label>
          <button id="voice-mute" type="button" aria-pressed="false">Silenciar voz</button>
        </div>
      </div>`;
    document.body.append(panel);
    this.log = panel.querySelector('[role=log]')!;
    this.input = panel.querySelector('#chat-input')!;
    this.hold = panel.querySelector('#voice-hold')!;
    this.selector = panel.querySelector('#voice-mode')!;
    this.status = panel.querySelector('[role=status]')!;
    const range = panel.querySelector<HTMLSelectElement>('#chat-range')!;
    const volume = panel.querySelector<HTMLInputElement>('#voice-volume')!;
    this.chat.onclick = () => this.toggle(false);
    this.voiceButton.onclick = () => {
      if (this.mode !== 'push') this.toggle(true);
    };
    this.bindHold(this.voiceButton);
    this.bindHold(this.hold);
    panel.querySelector<HTMLButtonElement>('#comms-chat')!.onclick = () => this.show(false);
    panel.querySelector<HTMLButtonElement>('#comms-voice')!.onclick = () => this.show(true);
    panel.querySelector<HTMLButtonElement>('#comms-close')!.onclick = () => this.close();
    this.selector.onchange = () => {
      if (!this.voiceAvailable) return;
      this.press(false);
      actions.mode(this.selector.value as VoiceMode);
    };
    volume.oninput = () => actions.volume(volume.valueAsNumber);
    for (const [id, set] of [
      ['chat-mute', actions.muteChat],
      ['voice-mute', actions.mute],
    ] as const) {
      const button = panel.querySelector<HTMLButtonElement>('#' + id)!;
      button.onclick = () => {
        const muted = button.getAttribute('aria-pressed') !== 'true';
        button.setAttribute('aria-pressed', String(muted));
        set(muted);
      };
    }
    panel.querySelector('form')!.onsubmit = (event) => {
      event.preventDefault();
      const text = this.input.value.trim();
      if (!text || text.length > 200) return;
      actions.chat(text, range.value as ChatRange);
      this.input.value = '';
      this.input.focus();
    };
    const capture = { signal: this.events.signal, capture: true };
    window.addEventListener('keydown', (e) => this.key(e), capture);
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.code === 'KeyM' || this.holdKey(e)) this.press(false);
      },
      capture,
    );
    window.addEventListener('blur', () => this.press(false), capture);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.press(false);
      },
      capture,
    );
    window.addEventListener(
      'pointerdown',
      (e) => {
        const target = e.target as Node;
        if (!panel.hidden && !panel.contains(target) && !controls.contains(target)) this.close();
      },
      capture,
    );
    this.availability(voiceAvailable);
  }

  availability(available: boolean) {
    this.voiceAvailable = available;
    for (const control of this.panel.querySelectorAll('#voice-pane :is(input,select,button)'))
      control.toggleAttribute('disabled', !available);
    this.panel.querySelector<HTMLElement>('#mic-consent')!.hidden = !available;
    this.voice('off', modes.off, false, false);
  }

  private key(e: KeyboardEvent) {
    const target = e.target instanceof Element ? e.target : null;
    if (document.querySelector('dialog[open], .bag-window, .place-prompt')) return;
    const shortcut = !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing;
    const enter = e.code === 'Enter' || e.code === 'NumpadEnter';
    const pushKey =
      e.code === 'KeyM' &&
      (this.status.parentElement!.contains(target) ||
        !target?.matches('input,textarea,select,[contenteditable]'));
    if (shortcut && this.mode === 'push' && (pushKey || this.holdKey(e))) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) this.press(true);
      return;
    }
    if (!this.panel.hidden && (this.panel.contains(target) || e.code === 'Escape')) {
      e.stopImmediatePropagation();
      if (e.code === 'Escape' && !e.isComposing) {
        e.preventDefault();
        this.close();
      } else if (shortcut && enter && target === this.input) {
        e.preventDefault();
        if (!e.repeat) this.input.form!.requestSubmit();
      }
      return;
    }
    if (shortcut && enter && !target?.matches('input,textarea,select,button,[contenteditable]')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) this.show(false);
    }
  }

  private holdKey(e: KeyboardEvent) {
    return (
      (e.target === this.hold || e.target === this.voiceButton) &&
      (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter')
    );
  }

  private bindHold(button: HTMLButtonElement) {
    button.onpointerdown = (e) => {
      if (this.mode !== 'push' || e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      this.press(true);
    };
    button.onpointerup =
      button.onpointercancel =
      button.onlostpointercapture =
        () => this.press(false);
    button.oncontextmenu = (e) => e.preventDefault();
  }

  private press(active: boolean) {
    if (this.pressing === active || (active && this.mode !== 'push')) return;
    this.pressing = active;
    this.actions.pressed(active);
  }

  private toggle(voice: boolean) {
    if (!this.panel.hidden && this.log.parentElement!.hidden === voice) this.close();
    else this.show(voice);
  }

  private show(voice: boolean) {
    if (this.panel.hidden) this.actions.stop();
    this.press(false);
    this.panel.hidden = false;
    this.log.parentElement!.hidden = voice;
    this.status.parentElement!.hidden = !voice;
    this.panel.querySelector('#comms-chat')!.setAttribute('aria-pressed', String(!voice));
    this.panel.querySelector('#comms-voice')!.setAttribute('aria-pressed', String(voice));
    this.chat.setAttribute('aria-expanded', String(!voice));
    this.voiceButton.setAttribute('aria-expanded', String(voice));
    if (voice) {
      const focus = this.voiceAvailable
        ? this.selector
        : this.panel.querySelector<HTMLButtonElement>('#comms-voice')!;
      focus.focus({ preventScroll: true });
    } else {
      this.unread = 0;
      this.badge.hidden = true;
      this.log.scrollTop = this.log.scrollHeight;
      this.input.focus({ preventScroll: true });
    }
  }

  private close() {
    this.press(false);
    this.panel.hidden = true;
    this.chat.setAttribute('aria-expanded', 'false');
    this.voiceButton.setAttribute('aria-expanded', 'false');
  }

  line(name: string, text: string, range?: ChatRange) {
    const row = document.createElement('p');
    const author = document.createElement('strong');
    const prefix = range === 'whisper' ? ' · Susurro' : range === 'shout' ? ' · Grito' : '';
    author.textContent = name + prefix;
    row.dataset.range = range ?? 'system';
    row.append(author, ' ', text);
    this.log.append(row);
    if (this.log.childElementCount > 60) this.log.firstElementChild!.remove();
    if (this.panel.hidden || this.log.parentElement!.hidden) {
      this.unread = Math.min(this.unread + 1, 99);
      this.badge.textContent = String(this.unread);
      this.badge.hidden = false;
    } else this.log.scrollTop = this.log.scrollHeight;
  }

  voice(mode: VoiceMode, status: string, speaking: boolean, hearing: boolean) {
    if (!this.voiceAvailable) {
      this.status.textContent = 'La voz de proximidad aún no está habilitada en esta sala.';
      this.voiceButton.title = 'Voz no disponible';
      this.voiceButton.setAttribute('aria-label', this.voiceButton.title);
      return;
    }
    if (this.mode !== mode) this.press(false);
    this.mode = mode;
    this.selector.value = mode;
    this.controls.dataset.mode = mode;
    this.controls.classList.toggle('speaking', speaking);
    this.controls.classList.toggle('hearing', hearing);
    this.hold.hidden = this.voiceButton.querySelector('kbd')!.hidden = mode !== 'push';
    this.hold.classList.toggle('speaking', speaking);
    const label = mode === 'push' ? 'Mantén pulsado para hablar (M)' : 'Voz cercana';
    this.voiceButton.title = label + ' · ' + status;
    this.voiceButton.setAttribute('aria-label', label);
    if (this.status.textContent !== status) this.status.textContent = status;
  }

  dispose() {
    this.press(false);
    this.events.abort();
    this.panel.remove();
    this.controls.remove();
  }
}
