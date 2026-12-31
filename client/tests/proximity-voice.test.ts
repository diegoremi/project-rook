import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DuoWorld } from '../src/explore/duo';
import type { CommsChannel } from '../src/explore/duo-client';
import { ProximityVoice } from '../src/explore/proximity-voice';
import { acousticPath } from '../src/explore/voice-audio';
import type { VoiceLink } from '../src/explore/voice-link';

// Keep the real attenuation and visibility math. No test opens a device or a socket.
const { audioFactory, linkFactory } = vi.hoisted(() => ({
  audioFactory: vi.fn(),
  linkFactory: vi.fn((...args: ConstructorParameters<typeof VoiceLink>) => ({
    id: args[0],
    receive: vi.fn(),
    close: vi.fn(),
  })),
}));
vi.mock('../src/explore/voice-audio', async (original) => ({
  ...(await original<typeof import('../src/explore/voice-audio')>()),
  VoiceAudio: audioFactory,
}));
vi.mock('../src/explore/voice-link', () => ({ VoiceLink: linkFactory }));

describe('Acoustic path', () => {
  const open = () => true;
  const at = (x: number, y = 0, below = false) => ({ tile: { x, y }, position: { x, y }, below });

  it('uses confirmed tiles and floor for eligibility, even during a step', () => {
    expect(acousticPath(at(0), undefined, open)).toBeUndefined();
    expect(acousticPath(at(0), at(1, 0, true), open)).toBeUndefined();
    expect(acousticPath(at(0), { ...at(8), position: { x: 7.1, y: 0 } }, open)).toBeUndefined();
    expect(acousticPath(at(0), { ...at(7, 7), position: { x: 7.9, y: 7 } }, open)?.volume).toBe(
      0.15,
    );
  });

  it('interpolates distance, keeps near speech clear and pans in both directions', () => {
    const volumes = Array.from({ length: 8 }, (_, x) => acousticPath(at(0), at(x), open)?.volume);
    expect(volumes).toEqual([1, 1, 1, 0.85, 0.7, 0.5, 0.3, 0.15]);
    const moving = { ...at(4), position: { x: 4.5, y: 0 } };
    expect(acousticPath(at(0), moving, open)?.volume).toBeCloseTo(0.6);
    expect(acousticPath(at(0), moving, open)?.pan).toBeCloseTo(4.5 / 7);
    expect(acousticPath(at(0), at(0, 5), open)?.pan).toBe(0);
    expect(acousticPath(at(0), at(7), open)?.pan).toBe(0.85);
    expect(acousticPath(at(7), at(0), open)?.pan).toBe(-0.85);
  });

  it('muffles walls and blocked corners and adds reflections only underground', () => {
    const wall = (x: number, y: number) => x !== 1 || y !== 0;
    const direct = acousticPath(at(0), at(3), open)!;
    expect(direct).toMatchObject({ cutoff: 18000, echo: 0 });
    const muffled = acousticPath(at(0), at(3), wall)!;
    expect(muffled.volume).toBeCloseTo(direct.volume * 0.35);
    expect(muffled).toMatchObject({ cutoff: 950, echo: 0, pan: direct.pan });
    expect(acousticPath(at(0, 0, true), at(1, 1, true), wall)).toMatchObject({
      volume: 0.35,
      cutoff: 950,
      echo: 0.11,
    });
  });
});

function setup() {
  const world = new DuoWorld();
  const host = world.join()!;
  world.join();
  const frame = world.tick(25).get(host)!;
  const track = { enabled: true, stop: vi.fn(), onended: null as null | (() => void) };
  const mic = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(mic);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  const audio = {
    stream: {},
    resume: vi.fn().mockResolvedValue(undefined),
    hasMic: false,
    input: vi.fn(() => {
      audio.hasMic = true;
    }),
    stopMic: vi.fn(() => {
      audio.hasMic = false;
    }),
    listen: vi.fn(),
    unlisten: vi.fn(),
    close: vi.fn(),
    position: vi.fn(),
    levels: vi.fn((active: boolean, auto: boolean, held: boolean, audible: boolean) => ({
      speaking: active && (auto || held),
      hearing: active && audible,
    })),
  };
  audioFactory.mockReturnValue(audio);
  const report = vi.fn();
  const send = vi.fn<CommsChannel['send']>(() => true);
  const channel = { voiceAvailable: true, send };
  const voice = new ProximityVoice(channel, report);
  const grant = (link: string | null = 'near') => voice.receive({ type: 'voice-link', link });
  function connect() {
    voice.position(frame);
    grant();
    const [, , signal, playback, failed] = linkFactory.mock.calls.at(-1)!;
    const link = linkFactory.mock.results.at(-1)!.value;
    const peer = {} as MediaStreamTrack;
    playback(peer);
    vi.advanceTimersByTime(30);
    return { link, peer, signal, failed, playback };
  }
  return { frame, voice, audio, getUserMedia, mic, track, channel, report, send, grant, connect };
}

describe('Proximity voice', () => {
  let session: ReturnType<typeof setup>;
  beforeEach(() => {
    vi.useFakeTimers();
    session = setup();
  });
  afterEach(() => {
    session.voice.dispose();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('requires explicit opt-in and never prompts if the room has no voice service', async () => {
    const { voice, channel, frame, send, grant, getUserMedia } = session;
    voice.position(frame);
    grant();
    voice.press(true);
    channel.voiceAvailable = false;
    for (const mode of ['listen', 'push', 'auto'] as const) await voice.choose(mode);
    expect(audioFactory).not.toHaveBeenCalled();
    expect(linkFactory).not.toHaveBeenCalled();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('listens without microphone permission and needs both proximity and an SFU grant', async () => {
    const { voice, frame, audio, getUserMedia, send, grant, connect } = session;
    await voice.choose('listen');
    expect(send).toHaveBeenCalledWith({ type: 'voice', enabled: true });
    grant();
    voice.position({ ...frame, peer: undefined });
    grant();
    voice.position({ ...frame, peer: { ...frame.peer!, below: !frame.me.below } });
    grant();
    voice.position(frame);
    expect(linkFactory).not.toHaveBeenCalled();
    const { peer } = connect();
    expect(linkFactory).toHaveBeenCalledOnce();
    expect(audio.listen).toHaveBeenCalledWith(peer);
    voice.press(true);
    expect(audio.levels).toHaveBeenLastCalledWith(true, false, false, true);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('discards a late permission result after the player switches to listen only', async () => {
    const { voice, getUserMedia, track, audio, mic, send, report } = session;
    let allow!: (stream: typeof mic) => void;
    getUserMedia.mockReturnValueOnce(
      new Promise<typeof mic>((resolve) => {
        allow = resolve;
      }),
    );
    const pending = voice.choose('auto');
    await Promise.resolve();
    expect(getUserMedia).toHaveBeenCalledOnce();
    await voice.choose('listen');
    allow(mic);
    await pending;
    expect(track.stop).toHaveBeenCalledOnce();
    expect(audio.input).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledOnce();
    expect(report).toHaveBeenLastCalledWith('listen', expect.any(String), false, false);
  });

  it('keeps the chosen mode visible while permission is pending, even as the peer starts talking', async () => {
    const { voice, getUserMedia, mic, report, connect } = session;
    await voice.choose('listen');
    let allow!: (stream: typeof mic) => void;
    getUserMedia.mockReturnValueOnce(
      new Promise<typeof mic>((resolve) => {
        allow = resolve;
      }),
    );
    const pending = voice.choose('auto');
    await Promise.resolve();
    connect();
    expect(report).toHaveBeenLastCalledWith(
      'auto',
      expect.stringContaining('Esperando permiso'),
      false,
      false,
    );
    allow(mic);
    await pending;
    expect(report).toHaveBeenLastCalledWith('auto', expect.any(String), true, true);
  });

  it('fails closed on microphone denial', async () => {
    const { voice, getUserMedia, audio, send, report } = session;
    getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
    await voice.choose('push');
    expect(send).not.toHaveBeenCalled();
    expect(audio.close).toHaveBeenCalledOnce();
    expect(report).toHaveBeenLastCalledWith(
      'off',
      expect.stringContaining('permiso'),
      false,
      false,
    );
  });

  it('opens push-to-talk only for a fresh press on a connected, nearby link', async () => {
    const { voice, frame, audio, getUserMedia, track, connect, report } = session;
    await voice.choose('push');
    expect(getUserMedia).toHaveBeenCalledWith({ video: false, audio: expect.any(Object) });
    expect(track.enabled).toBe(false);
    voice.press(true);
    const { link } = connect();
    expect(audio.levels).toHaveBeenLastCalledWith(true, false, false, true);
    voice.press(true);
    expect(report).toHaveBeenLastCalledWith('push', expect.any(String), true, true);
    voice.press(false);
    expect(audio.levels).toHaveBeenLastCalledWith(true, false, false, true);
    voice.press(true);
    const far = { ...frame.me.tile, x: frame.me.tile.x + 8 };
    voice.position({ ...frame, peer: { ...frame.peer!, tile: far } });
    expect(link.close).toHaveBeenCalledOnce();
    expect(audio.levels).toHaveBeenLastCalledWith(false, false, false, true);
    connect();
    expect(audio.levels).toHaveBeenLastCalledWith(true, false, false, true);
  });

  it('silences only the peer and restores the chosen volume, independent of automatic capture', async () => {
    const { voice, audio, connect, getUserMedia } = session;
    await voice.choose('auto');
    connect();
    voice.mute(true);
    voice.setVolume(42);
    vi.advanceTimersByTime(30);
    expect(audio.position).toHaveBeenLastCalledWith(expect.any(Object), 0);
    expect(audio.levels).toHaveBeenLastCalledWith(true, true, false, false);
    voice.mute(false);
    expect(audio.position).toHaveBeenLastCalledWith(expect.any(Object), 0.42);
    await voice.choose('listen');
    expect(audio.stopMic).toHaveBeenCalledOnce();
    expect(audio.levels).toHaveBeenLastCalledWith(true, false, false, true);
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('ignores stale signaling and releases the current connection on disconnect', async () => {
    const { voice, connect, grant, send, audio } = session;
    await voice.choose('listen');
    const { link, signal, playback, peer } = connect();
    const ready = { type: 'ready' } as const;
    voice.receive({ type: 'voice-signal', link: 'other', signal: ready });
    expect(link.receive).not.toHaveBeenCalled();
    voice.receive({ type: 'voice-signal', link: 'near', signal: ready });
    expect(link.receive).toHaveBeenCalledWith(ready);
    grant(null);
    signal(ready);
    playback(peer);
    expect(send).toHaveBeenCalledOnce();
    expect(audio.listen).toHaveBeenCalledOnce();
    const active = connect();
    send.mockReturnValue(false);
    active.signal(ready);
    expect(active.link.close).toHaveBeenCalledOnce();
    expect(audio.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['microphone', 'visibility', 'link', 'off'])(
    'stops capture on %s loss or opt-out',
    async (reason) => {
      const { voice, connect, track, send, audio, report } = session;
      await voice.choose('auto');
      const { link, failed } = connect();
      if (reason === 'microphone') track.onended!();
      if (reason === 'visibility') {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        document.dispatchEvent(new Event('visibilitychange'));
      }
      if (reason === 'link') failed();
      if (reason === 'off') await voice.choose('off');
      expect(send).toHaveBeenLastCalledWith({ type: 'voice', enabled: false });
      expect(link.close).toHaveBeenCalledOnce();
      expect(audio.close).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      expect(report).toHaveBeenLastCalledWith('off', expect.any(String), false, false);
    },
  );
});
