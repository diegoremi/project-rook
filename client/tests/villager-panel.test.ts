import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CommsPanel } from '../src/explore/comms-panel';
import { VillagerPanel } from '../src/explore/villager-panel';
import { villagers } from '../src/explore/villagers';

const get = (id: string) => document.getElementById('villager-' + id)!;
const click = (id: string) => get(id).click();
const key = (code: string) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }),
  );

describe('Private villager conversations', () => {
  const actions = { choose: vi.fn(), close: vi.fn(), replay: vi.fn(), mute: vi.fn() };
  let panel: VillagerPanel;

  beforeEach(() => {
    document.body.innerHTML = '<header></header>';
    panel = new VillagerPanel(actions, true);
    // jsdom does not implement the native dialog methods.
    const dialog = get('panel') as HTMLDialogElement;
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
    };
  });

  afterEach(() => {
    panel.dispose();
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it('shows character-specific topics, plain subtitles and preserves focus across replies', () => {
    expect(panel.opened).toBe(false);
    for (const speaker of villagers) {
      panel.show(speaker.id, speaker.lines.hello1);
      expect(panel.opened).toBe(true);
      expect(get('name').textContent).toBe(speaker.name);
      expect(get('title').textContent).toBe(speaker.title);
      expect(get('line').textContent).toBe(speaker.lines.hello1);
      expect(document.activeElement).toBe(get('topic1'));
      speaker.topics.forEach((topic, index) => {
        const id = 'topic' + (index + 1);
        expect(get(id).textContent).toBe(topic);
        click(id);
        expect(actions.choose).toHaveBeenLastCalledWith(id);
      });
      get('topic3').focus();
      panel.show(speaker.id, '<b>Escucha</b>');
      expect(get('line').textContent).toBe('<b>Escucha</b>');
      expect(get('line').childElementCount).toBe(0);
      expect(document.activeElement).toBe(get('topic3'));
      click('bye');
      expect(actions.choose).toHaveBeenLastCalledWith('bye');
      expect(panel.opened).toBe(true);
      panel.hide();
      expect(get('line').textContent).toBe('');
    }
    expect(actions.close).not.toHaveBeenCalled();
  });

  it('mutes only villager playback and retains the choice across conversations', () => {
    panel.show('bran', 'Hola');
    click('replay');
    expect(actions.replay).not.toHaveBeenCalled();
    click('mute');
    expect(actions.mute).toHaveBeenCalledWith(false);
    panel.hide();
    panel.show('maren', 'Hola');
    expect(get('mute').getAttribute('aria-pressed')).toBe('false');
    click('replay');
    expect(actions.replay).toHaveBeenCalledOnce();
    click('mute');
    expect(actions.mute).toHaveBeenLastCalledWith(true);
    click('replay');
    expect(actions.replay).toHaveBeenCalledOnce();
    expect(get('line').textContent).toBe('Hola');
  });

  it('dismisses once via button, backdrop or system cancel without requesting dialogue', () => {
    for (const close of [
      () => click('close'),
      () => click('panel'),
      () => get('panel').dispatchEvent(new Event('cancel')),
    ]) {
      panel.show('guardian', 'Hola');
      close();
      expect(panel.opened).toBe(false);
    }
    expect(actions.close).toHaveBeenCalledTimes(3);
    expect(actions.choose).not.toHaveBeenCalled();
  });

  it('shields gameplay, chat and push-to-talk while preserving native button activation', () => {
    const gameKey = vi.fn();
    const pressed = vi.fn();
    const comms = new CommsPanel(
      {
        chat: vi.fn(),
        mode: vi.fn(),
        pressed,
        mute: vi.fn(),
        muteChat: vi.fn(),
        volume: vi.fn(),
        stop: vi.fn(),
      },
      true,
    );
    comms.voice('push', 'Listo', false, false);
    window.addEventListener('keydown', gameKey);
    try {
      panel.show('maren', 'Hola');
      for (const code of ['Enter', 'Space', 'KeyM', 'KeyW', 'Digit1', 'Tab'])
        expect(key(code)).toBe(true);
      expect(pressed).not.toHaveBeenCalled();
      expect(document.getElementById('comms-panel')!.hidden).toBe(true);
      expect(key('Escape')).toBe(false);
      expect(actions.close).toHaveBeenCalledOnce();
      expect(gameKey).not.toHaveBeenCalled();
      expect(panel.opened).toBe(false);
      key('KeyW');
      expect(gameKey).toHaveBeenCalledOnce();
      key('KeyM');
      expect(pressed).toHaveBeenCalledWith(true);
    } finally {
      window.removeEventListener('keydown', gameKey);
      comms.dispose();
    }
  });
});
