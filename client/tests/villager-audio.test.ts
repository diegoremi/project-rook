import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VillagerAudio } from '../src/explore/villager-audio';
import { villagers, type VillagerEvent } from '../src/explore/villagers';

const clips = {
  './art/voices/bran-hello1.mp3': '/bran.mp3',
  './art/voices/maren-topic3a.mp3': '/maren.mp3',
};
const greeting: VillagerEvent = { type: 'npc', id: 'bran', line: 'hello1' };
const story: VillagerEvent = { type: 'npc', id: 'maren', line: 'topic3a' };
const flush = () => vi.advanceTimersByTimeAsync(0);

function setup() {
  const param = () => ({ value: 0, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() });
  const stereo = { pan: param(), connect: vi.fn() };
  const gain = { gain: param(), connect: vi.fn(() => stereo) };
  const createBufferSource = vi.fn(() => ({
    buffer: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  }));
  const context = {
    currentTime: 1,
    state: 'running',
    createStereoPanner: () => stereo,
    createGain: () => gain,
    createBufferSource,
    decodeAudioData: vi.fn(async () => 'decoded'),
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  };
  const create = vi.fn(() => context);
  vi.stubGlobal('AudioContext', create);
  const fetch = vi.fn().mockResolvedValue({
    ok: true,
    arrayBuffer: async () => new ArrayBuffer(1),
  });
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  const player = new VillagerAudio(clips);
  const source = () => createBufferSource.mock.results.at(-1)!.value;
  return { player, source, create, context, fetch, gain, stereo };
}

it('ships exactly one MP3 per scripted villager line', () => {
  const files = import.meta.glob('../src/explore/art/voices/*.mp3');
  const expected = villagers.flatMap(({ id, lines }) =>
    Object.keys(lines).map((line) => `../src/explore/art/voices/${id}-${line}.mp3`),
  );
  expect(Object.keys(files).sort()).toEqual(expected.sort());
});

describe('Prerecorded local villager audio', () => {
  let audio: ReturnType<typeof setup>;
  beforeEach(() => {
    vi.useFakeTimers();
    audio = setup();
  });
  afterEach(() => {
    audio.player.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('unlocks on gestures, fetches only the requested clip and resets the mix on replay', async () => {
    const { player, create, context, fetch, gain, stereo, source } = audio;
    expect(player.muted).toBe(false);
    expect(create).not.toHaveBeenCalled();
    context.state = 'suspended';
    window.dispatchEvent(new Event('pointerdown'));
    expect(context.resume).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    context.state = 'running';
    player.play(greeting);
    player.spatial(0.4, -0.5);
    await flush();
    expect(create).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toBe('/bran.mp3');
    expect(gain.gain.setTargetAtTime.mock.calls[0][0]).toBe(0.4);
    expect(stereo.pan.setTargetAtTime.mock.calls[0][0]).toBe(-0.5);
    expect(source().connect).toHaveBeenCalledWith(gain);
    const first = source();
    player.play(greeting);
    expect(first.stop).toHaveBeenCalledOnce();
    expect(source()).not.toBe(first);
    expect(source().start).toHaveBeenCalledOnce();
    expect(gain.gain.value).toBe(1);
    expect(stereo.pan.value).toBe(0);
    expect(fetch).toHaveBeenCalledOnce();
    expect(context.decodeAudioData).toHaveBeenCalledOnce();
  });

  it('never plays an obsolete decode or a response received after stop', async () => {
    const { player, context, source, fetch } = audio;
    let finish!: (buffer: string) => void;
    context.decodeAudioData.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    player.play(greeting);
    await flush();
    player.play(story);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    await flush();
    finish('obsolete');
    await flush();
    expect(context.createBufferSource).toHaveBeenCalledOnce();
    expect(source().buffer).toBe('decoded');
    player.play(greeting);
    player.stop();
    await flush();
    expect(context.createBufferSource).toHaveBeenCalledOnce();
  });

  it('stops on blur, hidden and mute without restoring earlier lines or touching player voice', async () => {
    const { player, fetch, source, context } = audio;
    localStorage.setItem('voice-mode', 'push');
    player.play(story);
    await flush();
    window.dispatchEvent(new Event('blur'));
    expect(source().stop).toHaveBeenCalledOnce();
    player.play(greeting);
    window.dispatchEvent(new Event('focus'));
    player.play(story);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(source().stop).toHaveBeenCalledOnce();
    player.play(greeting);
    hidden.mockReturnValue(false);
    player.play(story);
    player.setMuted(true);
    expect(source().stop).toHaveBeenCalledOnce();
    player.play(greeting);
    expect(fetch).toHaveBeenCalledOnce();
    player.dispose();
    window.dispatchEvent(new Event('keydown'));
    expect(context.close).toHaveBeenCalledOnce();
    expect(audio.create).toHaveBeenCalledOnce();
    const next = new VillagerAudio(clips);
    expect(next.muted).toBe(true);
    expect(localStorage.getItem('voice-mode')).toBe('push');
    next.dispose();
  });

  it('allows retry after a missing or corrupt clip and works without storage', async () => {
    const { player, fetch, context, source } = audio;
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw Error('Blocked');
    });
    player.setMuted(true);
    player.setMuted(false);
    fetch.mockResolvedValueOnce({ ok: false });
    context.decodeAudioData.mockRejectedValueOnce(Error('Bad MP3'));
    player.play(story);
    await flush();
    player.play(story);
    await flush();
    expect(context.createBufferSource).not.toHaveBeenCalled();
    player.play(story);
    await flush();
    expect(source().start).toHaveBeenCalledOnce();
  });
});
