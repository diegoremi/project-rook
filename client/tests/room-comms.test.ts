import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CommsEvent, CommsRequest } from '../src/explore/comms';
import { RoomComms } from '../src/explore/room-comms';
import { RoomSession } from '../src/explore/room-session';
import type { Seat } from '../src/explore/room-protocol';

const host = '11111111-1111-4111-8111-111111111111';
const guest = '22222222-2222-4222-8222-222222222222';
const invite = '33333333-3333-4333-8333-333333333333';
const enable = { type: 'voice', enabled: true } as const;
const offer = {
  type: 'offer',
  sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\na=sendonly\r\n',
};
const answer = {
  type: 'answer',
  sdp: offer.sdp + 'm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:1\r\na=recvonly\r\n',
};

function setup(configured = true) {
  const persist = vi.fn();
  const room = new RoomSession(undefined, 0, persist);
  room.join({ type: 'join', version: 1, token: host, create: true, invite });
  room.join({ type: 'join', version: 1, token: guest, invite });
  const { frames } = room.tick(50, 50);
  const a = frames.get(0)!.me;
  const b = frames.get(1)!.me;
  const inbox: CommsEvent[][] = [[], []];
  const backend = { open: vi.fn(), close: vi.fn(), receive: vi.fn() };
  const online = new Set<Seat>([0, 1]);
  const comms = new RoomComms(
    (seat) => (online.has(seat) ? frames.get(seat)?.me : undefined),
    (seat, event) => inbox[seat].push(event),
    configured ? backend : undefined,
  );
  function sync(now = 0) {
    comms.sync(frames, now);
  }
  function pair() {
    comms.receive(0, enable, 0);
    comms.receive(1, enable, 0);
    sync();
    return backend.open.mock.calls[0]?.[0] as string;
  }
  function signal(seat: Seat, link: string, signal: unknown) {
    comms.receive(seat, { type: 'voice-signal', link, signal } as CommsRequest, 0);
  }
  return { room, persist, a, b, inbox, online, comms, backend, sync, pair, signal };
}

beforeEach(() => {
  let id = 0;
  vi.spyOn(crypto, 'randomUUID').mockImplementation(
    () => `00000000-0000-4000-8000-00000000000${++id}`,
  );
});
afterEach(() => vi.restoreAllMocks());

describe('Authoritative local chat', () => {
  it.each([
    ['whisper', 2],
    ['say', 7],
    ['shout', 14],
  ] as const)(
    'delivers %s within %i tiles on the same floor using confirmed tiles only',
    (range, radius) => {
      const { a, b, comms, inbox } = setup();
      const chat = { type: 'chat', text: 'Hola', range } as const;
      a.tile = { x: 1, y: 1 };
      b.tile = { x: 1 + radius, y: 1 + radius };
      comms.receive(0, chat, 0);
      expect(inbox[1]).toEqual(inbox[0]);
      expect(inbox[1][0]).toMatchObject({ delivered: 1 });
      b.tile = { x: 2 + radius, y: 1 };
      comms.receive(0, chat, 500);
      b.tile = a.tile;
      b.below = true;
      comms.receive(0, chat, 1000);
      expect(inbox[1]).toHaveLength(1);
      expect(inbox[0].slice(1)).toMatchObject([{ delivered: 0 }, { delivered: 0 }]);
    },
  );

  it('takes identity from the sender, sanitizes control codes and excludes extra fields', () => {
    const { a, b, comms, inbox, persist } = setup();
    a.selected = 3;
    const chat = {
      type: 'chat',
      text: '   ¡Hola!\n\t\u0000\u202e    🐉  ',
      range: 'say',
      selected: b.selected,
      from: b.id,
      token: host,
      tile: b.tile,
    } as const;
    comms.receive(0, chat, 0);
    expect(inbox[1]).toEqual([
      { type: 'chat', text: '¡Hola! 🐉', range: 'say', from: a.id, selected: 3, delivered: 1 },
    ]);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('enforces per-seat pacing through reconnects and permits a message at exactly 500 ms', () => {
    const { comms, inbox, online } = setup();
    const chat = { type: 'chat', text: 'x'.repeat(200), range: 'say' } as const;
    comms.receive(0, chat, 0);
    comms.disconnect(0);
    comms.receive(0, chat, 499);
    expect(inbox[0].at(-1)).toMatchObject({ type: 'system' });
    comms.receive(1, chat, 499);
    comms.receive(0, chat, 500);
    expect(inbox[1]).toHaveLength(3);
    online.delete(1);
    comms.receive(1, chat, 1000);
    comms.receive(0, chat, 1000);
    expect(inbox[1]).toHaveLength(3);
    expect(inbox[0].at(-1)).toMatchObject({ delivered: 0 });
  });

  it('rejects invalid ranges, non-text, invisible and oversized messages privately', () => {
    const { comms, inbox } = setup();
    const invalid = [
      { range: '__proto__' },
      { range: ['shout'] },
      { range: 'global' },
      { text: 4 },
      { text: '  \u200b\t\u0001 ' },
      { text: 'x'.repeat(201) },
    ];
    invalid.forEach((extra, i) =>
      comms.receive(
        0,
        { type: 'chat', text: 'hola', range: 'say', ...extra } as CommsRequest,
        i * 500,
      ),
    );
    expect(inbox[0]).toHaveLength(invalid.length);
    expect(inbox[0].every((event) => event.type === 'system')).toBe(true);
    expect(inbox[1]).toEqual([]);
  });
});

describe('Proximity voice permissions', () => {
  it('never pairs callers or relays client signals when the SFU is unavailable', () => {
    const { comms, pair, signal, inbox } = setup(false);
    expect(comms.voiceAvailable).toBe(false);
    expect(pair()).toBeUndefined();
    signal(0, 'invented', offer);
    expect(inbox[0]).toMatchObject([{ type: 'system' }]);
    expect(inbox[1]).toMatchObject([{ type: 'system' }]);
  });

  it('requires two explicit opt-ins and rotates the grant at the 7-tile boundary', () => {
    const { a, b, comms, inbox, backend, sync, signal } = setup();
    a.tile = { x: 1, y: 1 };
    b.tile = { x: 9, y: 1 };
    comms.receive(1, enable, 0);
    sync();
    comms.receive(0, enable, 0);
    sync();
    expect(backend.open).not.toHaveBeenCalled();
    b.tile = { x: 8, y: 8 };
    sync(50);
    sync(100);
    const first = backend.open.mock.calls[0][0];
    expect(inbox[0]).toEqual([{ type: 'voice-link', link: first }]);
    expect(inbox[1]).toEqual(inbox[0]);
    b.tile = { x: 9, y: 8 };
    signal(0, first, offer);
    expect(backend.receive).not.toHaveBeenCalled();
    sync(150);
    expect(backend.close).toHaveBeenCalledWith(first);
    expect(inbox[1].at(-1)).toEqual({ type: 'voice-link', link: null });
    b.tile = a.tile;
    sync(200);
    expect(backend.open).toHaveBeenCalledTimes(1);
    sync(1050);
    expect(backend.open.mock.calls[1][0]).not.toBe(first);
    signal(0, first, offer);
    expect(backend.receive).not.toHaveBeenCalled();
    comms.receive(1, { type: 'voice', enabled: false }, 1100);
    expect(backend.close).toHaveBeenCalledTimes(2);
  });

  it('revokes even if both use the stairs together and requires reconsent after socket replacement', () => {
    const { a, b, comms, backend, pair, sync } = setup();
    const first = pair();
    expect(comms.isActive(first)).toBe(true);
    a.below = b.below = true;
    sync(1200);
    expect(comms.isActive(first)).toBe(false);
    expect(backend.close).toHaveBeenCalledWith(first);
    a.below = false;
    sync(2400);
    expect(backend.close).toHaveBeenCalledTimes(2);
    b.below = false;
    sync(2500);
    expect(backend.open).toHaveBeenCalledTimes(3);
    comms.disconnect(1);
    sync(3600);
    expect(backend.close).toHaveBeenCalledTimes(3);
    expect(backend.open).toHaveBeenCalledTimes(3);
    comms.receive(1, enable, 3700);
    sync(3750);
    expect(backend.open).toHaveBeenCalledTimes(4);
  });

  it('validates one audio-only SDP exchange per seat and never forwards it to the peer', () => {
    const { backend, comms, pair, signal, inbox } = setup();
    const id = pair();
    for (const bad of [
      null,
      { type: 'failed' },
      { type: 'ready' },
      { type: 'ice' },
      answer,
      { type: 'offer', sdp: 42 },
      { type: 'offer', sdp: answer.sdp },
      { type: 'offer', sdp: offer.sdp.replace('audio', 'video') },
      { type: 'offer', sdp: offer.sdp.replace('mid:0', 'mid:2') },
      { type: 'offer', sdp: offer.sdp + 'a=' + 'a'.repeat(4096) },
    ])
      signal(0, id, bad);
    expect(backend.receive).not.toHaveBeenCalled();
    signal(0, id, { ...offer, sessionId: 'spoof' });
    signal(0, id, offer);
    signal(0, id, answer);
    expect(backend.receive).toHaveBeenCalledTimes(1);
    expect(backend.receive).toHaveBeenCalledWith(0, {
      type: 'voice-signal',
      link: id,
      signal: offer,
    });
    signal(1, id, offer);
    signal(0, id, { type: 'ready', extra: true });
    expect(comms.expectsSfuAnswer(0)).toBe(true);
    expect(comms.expectsSfuAnswer(1)).toBe(false);
    signal(0, id, { type: 'answer', sdp: offer.sdp });
    signal(0, id, answer);
    signal(0, id, answer);
    expect(backend.receive).toHaveBeenCalledTimes(4);
    expect(backend.receive).toHaveBeenLastCalledWith(0, {
      type: 'voice-signal',
      link: id,
      signal: answer,
    });
    expect(inbox[0]).toEqual([{ type: 'voice-link', link: id }]);
    expect(inbox[1]).toEqual(inbox[0]);
    expect(comms.expectsSfuAnswer(0)).toBe(false);
  });
});
