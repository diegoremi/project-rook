import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VoiceMessage, VoiceSignal } from '../src/explore/comms';
import { RoomSfu } from '../src/explore/room-sfu';

const base = 'https://rtc.live.cloudflare.com/v1/apps/app/sessions/';
const message = (signal: VoiceSignal, link = 'pair'): VoiceMessage => ({
  type: 'voice-signal',
  link,
  signal,
});
const offer = message({ type: 'offer', sdp: 'browser offer' });
const ready = message({ type: 'ready' });
const answer = message({ type: 'answer', sdp: 'browser answer' });
const failed = message({ type: 'failed' });
const local = {
  tracks: [{ mid: '0' }],
  sessionDescription: { type: 'answer', sdp: 'SFU answer' },
};
const remote = {
  requiresImmediateRenegotiation: true,
  tracks: [{ mid: '7' }],
  sessionDescription: { type: 'offer', sdp: 'SFU offer' },
};
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('Room voice through the Cloudflare Realtime SFU', () => {
  const send = vi.fn();
  const request = vi.fn<typeof fetch>();
  let sfu: RoomSfu;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', request);
    request.mockImplementation(async () => Response.json({ tracks: [{ mid: '0' }, { mid: '7' }] }));
    sfu = new RoomSfu('app', 'secret', send);
    sfu.open('pair');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    request.mockReset();
    send.mockClear();
  });

  function reply(...bodies: object[]) {
    for (const body of bodies) request.mockResolvedValueOnce(Response.json(body));
  }
  function calls() {
    return request.mock.calls.map(([url, options]) => [
      options?.method,
      String(url).replace(base, ''),
      options?.body && JSON.parse(String(options.body)),
    ]);
  }
  async function publish() {
    reply({ sessionId: 'one' }, { sessionId: 'two' }, local, local);
    sfu.receive(0, offer);
    sfu.receive(0, offer);
    sfu.receive(1, offer);
    await flush();
    sfu.receive(0, ready);
  }

  it('publishes once per seat, waits for both connections and only subscribes to the other seat', async () => {
    sfu.receive(0, message(offer.signal, 'stale'));
    sfu.receive(0, ready);
    sfu.receive(1, answer);
    await publish();
    const publication = {
      sessionDescription: offer.signal,
      tracks: [{ location: 'local', mid: '0', trackName: 'voice' }],
    };
    expect(calls()).toEqual([
      ['POST', 'new', undefined],
      ['POST', 'new', undefined],
      ['POST', 'one/tracks/new', publication],
      ['POST', 'two/tracks/new', publication],
    ]);
    const subscription = (sessionId: string) => ({
      tracks: [{ location: 'remote', sessionId, trackName: 'voice' }],
    });
    reply(remote, remote);
    sfu.receive(1, ready);
    sfu.receive(1, ready);
    await flush();
    expect(calls().slice(4)).toEqual([
      ['POST', 'one/tracks/new', subscription('two')],
      ['POST', 'two/tracks/new', subscription('one')],
    ]);
    reply({}, {});
    sfu.receive(0, answer);
    sfu.receive(1, answer);
    sfu.receive(1, answer);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls().slice(6)).toEqual([
      ['PUT', 'one/renegotiate', { sessionDescription: answer.signal }],
      ['PUT', 'two/renegotiate', { sessionDescription: answer.signal }],
    ]);
    expect(send.mock.calls).toEqual([
      [0, message({ type: 'answer', sdp: 'SFU answer' })],
      [1, message({ type: 'answer', sdp: 'SFU answer' })],
      [0, message({ type: 'offer', sdp: 'SFU offer' })],
      [1, message({ type: 'offer', sdp: 'SFU offer' })],
    ]);

    reply({ tracks: [{ mid: '0', errorCode: 'close_track_error' }] });
    sfu.close('pair');
    sfu.close('pair');
    await flush();
    const close = { force: true, tracks: [{ mid: '0' }, { mid: '7' }] };
    expect(calls().slice(8)).toEqual([
      ['PUT', 'one/tracks/close', close],
      ['PUT', 'two/tracks/close', close],
      ['PUT', 'one/tracks/close', { force: true, tracks: [{ mid: '7' }] }],
    ]);
    for (const [url, options] of request.mock.calls) {
      expect(String(url).startsWith(base)).toBe(true);
      expect(options).toMatchObject({
        headers: { Authorization: 'Bearer secret' },
        redirect: 'manual',
      });
    }
  });

  it('rejects a redirected session request without forwarding credentials or publishing', async () => {
    request.mockResolvedValueOnce(Response.redirect('https://elsewhere.invalid/', 307));
    sfu.receive(0, offer);
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      base + 'new',
      expect.objectContaining({ redirect: 'manual' }),
    );
    expect(send.mock.calls).toEqual([
      [0, failed],
      [1, failed],
    ]);
  });

  it('releases even late allocations without forwarding to a replacement link', async () => {
    await publish();
    send.mockClear();
    let finish!: (result: Response) => void;
    request.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    reply(remote);
    sfu.receive(1, ready);
    sfu.open('new');
    sfu.close('pair');
    await flush();
    expect(
      calls()
        .slice(6)
        .map((c) => c[1]),
    ).toEqual(['two/tracks/close']);
    finish(Response.json(remote));
    await flush();
    expect(calls()[7]).toEqual([
      'PUT',
      'one/tracks/close',
      { force: true, tracks: [{ mid: '0' }, { mid: '7' }] },
    ]);
    expect(send).not.toHaveBeenCalled();
    reply({ sessionId: 'fresh' }, local);
    sfu.receive(0, message(offer.signal, 'new'));
    await flush();
    expect(send).toHaveBeenCalledWith(0, message({ type: 'answer', sdp: 'SFU answer' }, 'new'));
  });

  it('retries only a missing publication before the first audio packet arrives', async () => {
    await publish();
    reply({ tracks: [{ errorCode: 'not_found_track_error' }] }, remote, remote);
    sfu.receive(1, ready);
    await vi.advanceTimersByTimeAsync(300);
    expect(calls()[6]).toEqual(calls()[4]);
    expect(send).toHaveBeenCalledWith(0, message({ type: 'offer', sdp: 'SFU offer' }));
    expect(send).toHaveBeenCalledWith(1, message({ type: 'offer', sdp: 'SFU offer' }));
  });

  it.each([
    { errorCode: 'session_error', errorDescription: 'sensitive details' },
    { sessionId: '../foreign' },
  ])('rejects failed or invalid session creation before publishing', async (result) => {
    reply(result);
    sfu.receive(0, offer);
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(send.mock.calls).toEqual([
      [0, failed],
      [1, failed],
    ]);
  });

  it('discards the pair on per-track errors even if the response includes an SDP', async () => {
    reply({ sessionId: 'one' }, { ...local, tracks: [{ errorCode: 'track_error' }] });
    sfu.receive(0, offer);
    await flush();
    sfu.receive(1, offer);
    expect(send.mock.calls).toEqual([
      [0, failed],
      [1, failed],
    ]);
    expect(calls().slice(2)).toEqual([
      ['PUT', 'one/tracks/close', { force: true, tracks: [{ mid: '0' }] }],
    ]);
  });

  it('does not replay an answer or expose upstream errors after an ambiguous HTTP failure', async () => {
    await publish();
    reply(remote, remote);
    sfu.receive(1, ready);
    await flush();
    send.mockClear();
    request.mockResolvedValueOnce(new Response('upstream details', { status: 502 }));
    sfu.receive(0, answer);
    await flush();
    sfu.receive(1, answer);
    expect(send.mock.calls).toEqual([
      [0, failed],
      [1, failed],
    ]);
    expect(
      calls()
        .slice(6)
        .map((c) => c[1])
        .sort(),
    ).toEqual(['one/renegotiate', 'one/tracks/close', 'two/tracks/close']);
  });

  it('expires stalled handshakes and releases both publications', async () => {
    await publish();
    send.mockClear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(send.mock.calls).toEqual([
      [0, failed],
      [1, failed],
    ]);
    expect(
      calls()
        .slice(4)
        .map((c) => c[1]),
    ).toEqual(['one/tracks/close', 'two/tracks/close']);
  });
});
