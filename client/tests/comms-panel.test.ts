import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommsPanel } from '../src/explore/comms-panel';

const get = <T extends HTMLElement = HTMLButtonElement>(id: string) =>
  document.getElementById(id) as T;

function key(code: string, target: EventTarget = window, type = 'keydown') {
  target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
}

describe('Online local communication controls', () => {
  let panel: CommsPanel;
  const actions = {
    chat: vi.fn(),
    mode: vi.fn(),
    pressed: vi.fn(),
    mute: vi.fn(),
    muteChat: vi.fn(),
    volume: vi.fn(),
    stop: vi.fn(),
  };

  beforeEach(() => {
    document.body.innerHTML = '<header></header>';
    panel = new CommsPanel(actions, true);
  });

  afterEach(() => {
    panel.dispose();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it('opens from Enter, shields typing from game keys and releases controls on escape', () => {
    const gameKey = vi.fn();
    const input = get<HTMLInputElement>('chat-input');
    window.addEventListener('keydown', gameKey);
    try {
      key('Enter');
      expect(document.activeElement).toBe(input);
      expect(actions.stop).toHaveBeenCalledOnce();
      for (const code of ['Space', 'KeyV', 'KeyC', 'KeyH', 'KeyM', 'Digit1', 'Escape'])
        key(code, input);
      expect(gameKey).not.toHaveBeenCalled();
      expect(get('comms-panel').hidden).toBe(true);
      key('KeyC');
      expect(gameKey).toHaveBeenCalledOnce();
    } finally {
      window.removeEventListener('keydown', gameKey);
    }
  });

  it('honors inventory and guide dialogs', () => {
    const layer = document.createElement('dialog');
    document.body.append(layer);
    layer.open = true;
    key('Enter');
    layer.open = false;
    layer.className = 'bag-window';
    key('Enter');
    expect(actions.stop).not.toHaveBeenCalled();
    expect(get('comms-panel').hidden).toBe(true);
  });

  it('sends only trimmed text in the chosen range and caps its scrollback', () => {
    get('chat-toggle').click();
    const input = get<HTMLInputElement>('chat-input');
    const send = () => input.form!.requestSubmit();
    expect(input.maxLength).toBe(200);
    for (const value of ['  ', 'x'.repeat(201)]) {
      input.value = value;
      send();
    }
    expect(actions.chat).not.toHaveBeenCalled();
    for (const range of ['say', 'whisper', 'shout']) {
      get<HTMLSelectElement>('chat-range').value = range;
      input.value = '    ¡Cuidado! ';
      send();
      expect(input.value).toBe('');
      expect(actions.chat).toHaveBeenLastCalledWith('¡Cuidado!', range);
    }
    get('comms-close').click();
    for (let i = 0; i < 90; i++) panel.line('Sistema', 'Aviso ' + i);
    panel.line('<b>Aliado</b>', '<img src=x onerror=alert(1)>', 'shout');
    const log = document.querySelector('[role=log]')!;
    expect(log.childElementCount).toBe(60);
    expect(log.querySelector('b,img')).toBeNull();
    expect(log.textContent).toContain('<img');
    const badge = get('chat-toggle').querySelector('b')!;
    expect(badge.hidden).toBe(false);
    get('chat-toggle').click();
    expect(badge.hidden).toBe(true);
  });

  it('starts muted by default and keeps chat, audio and level controls separate', () => {
    get('voice-toggle').click();
    const mode = get<HTMLSelectElement>('voice-mode');
    expect(mode.value).toBe('off');
    expect(actions.mode).not.toHaveBeenCalled();
    mode.value = 'listen';
    mode.dispatchEvent(new Event('change'));
    expect(actions.mode).toHaveBeenCalledWith('listen');
    get('voice-mute').click();
    expect(actions.mute).toHaveBeenCalledWith(true);
    expect(actions.muteChat).not.toHaveBeenCalled();
    const volume = get<HTMLInputElement>('voice-volume');
    volume.value = '43';
    volume.dispatchEvent(new Event('input'));
    expect(actions.volume).toHaveBeenCalledWith(43);
    get('comms-chat').click();
    get('chat-mute').click();
    expect(actions.muteChat).toHaveBeenCalledWith(true);
    expect(actions.mute).toHaveBeenCalledOnce();
  });

  it('requires push mode and releases the mic on blur, mode changes, chat and disposal', () => {
    key('KeyM');
    expect(actions.pressed).not.toHaveBeenCalled();
    const push = () => {
      panel.voice('push', 'Voz lista', false, false);
      key('KeyM');
      expect(actions.pressed).toHaveBeenLastCalledWith(true);
    };
    push();
    key('KeyM', window, 'keyup');
    expect(actions.pressed).toHaveBeenLastCalledWith(false);
    push();
    window.dispatchEvent(new Event('blur'));
    expect(actions.pressed).toHaveBeenLastCalledWith(false);
    push();
    panel.voice('listen', 'Solo escuchar', false, true);
    expect(actions.pressed).toHaveBeenLastCalledWith(false);
    push();
    key('Enter');
    key('KeyM', get('chat-input'));
    expect(actions.pressed).toHaveBeenLastCalledWith(false);
    get('comms-close').click();
    push();
    panel.dispose();
    key('KeyM');
    expect(actions.pressed).toHaveBeenLastCalledWith(false);
    expect(get('comms')).toBeNull();
  });

  it('keeps text functional when the room has no voice service', () => {
    panel.dispose();
    panel = new CommsPanel(actions, false);
    get('voice-toggle').click();
    for (const id of ['voice-mode', 'voice-volume', 'voice-mute'])
      expect(get(id).disabled).toBe(true);
    expect(get('voice-pane').textContent).toContain('aún no está habilitada');
    panel.voice('push', 'Voz lista', false, false);
    get('comms-close').click();
    key('KeyM');
    expect(actions.mode).not.toHaveBeenCalled();
    expect(actions.pressed).not.toHaveBeenCalled();
    key('Enter');
    expect(document.activeElement).toBe(get('chat-input'));
  });
});
