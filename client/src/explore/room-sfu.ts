import type { CommsEvent, VoiceMessage } from './comms';
import type { VoiceBackend } from './room-comms';
import type { Seat } from './room-protocol';

type Result = {
  errorCode?: string;
  sessionId?: string;
  tracks?: { mid?: string; errorCode?: string }[];
  sessionDescription?: { type: string; sdp: string };
  requiresImmediateRenegotiation?: boolean;
};
type Session = {
  stage: 'offer' | 'pending' | 'connecting' | 'ready' | 'answer' | 'live';
  id?: string;
  mids: string[];
  pending?: Promise<void>;
};
type Call = {
  link: string;
  sessions: [Session, Session];
  timeout: ReturnType<typeof setTimeout>;
};
const seats = [0, 1] as const;

/** Worker-only. One pair of fresh Realtime sessions per authorized voice link.
 * RoomComms checks proximity and SDP. Only this class selects publications. */
export class RoomSfu implements VoiceBackend {
  private active?: Call;

  constructor(
    private readonly appId: string,
    private readonly secret: string,
    private readonly send: (seat: Seat, event: CommsEvent) => void,
  ) {}

  open(link: string) {
    if (this.active) this.close(this.active.link);
    const call: Call = {
      link,
      sessions: [
        { stage: 'offer', mids: [] },
        { stage: 'offer', mids: [] },
      ],
      timeout: setTimeout(() => this.fail(call), 25_000),
    };
    this.active = call;
  }

  close(link: string) {
    const call = this.active;
    if (!call || call.link !== link) return;
    this.active = undefined;
    clearTimeout(call.timeout);
    for (const session of call.sessions) void this.release(session);
  }

  receive(seat: Seat, { link, signal }: VoiceMessage) {
    const call = this.active;
    if (!call || call.link !== link) return;
    const session = call.sessions[seat];
    if (signal.type === 'offer' && session.stage === 'offer') {
      session.stage = 'pending';
      session.pending = this.publish(call, seat, signal.sdp).catch(() => this.fail(call));
    } else if (signal.type === 'ready' && session.stage === 'connecting') {
      session.stage = 'ready';
      if (call.sessions.every((s) => s.stage === 'ready')) {
        for (const i of seats) {
          const receiver = call.sessions[i];
          receiver.stage = 'pending';
          receiver.pending = this.subscribe(call, i).catch(() => this.fail(call));
        }
      }
    } else if (signal.type === 'answer' && session.stage === 'answer') {
      session.stage = 'pending';
      session.pending = this.renegotiate(call, session, signal.sdp).catch(() => this.fail(call));
    }
  }

  private async publish(call: Call, seat: Seat, sdp: string) {
    const session = call.sessions[seat];
    const { sessionId } = await this.request('POST', 'new');
    if (this.active !== call) return;
    if (typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId)) throw new Error();
    session.id = sessionId;
    session.mids.push('0');
    const result = await this.request('POST', `${session.id}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp },
      tracks: [{ location: 'local', mid: '0', trackName: 'voice' }],
    });
    this.forward(call, seat, result, 'answer');
  }

  private async subscribe(call: Call, seat: Seat) {
    const session = call.sessions[seat];
    const sessionId = call.sessions[seat === 0 ? 1 : 0].id;
    for (let attempt = 0; this.active === call; attempt++) {
      const result = await this.request('POST', `${session.id}/tracks/new`, {
        tracks: [{ location: 'remote', sessionId, trackName: 'voice' }],
      });
      const track = result.tracks?.[0];
      // The first audio packet can arrive just after the connection becomes ready.
      // Retry only an explicit miss, never an ambiguous allocation.
      if (
        attempt < 2 &&
        track?.errorCode === 'not_found_track_error' &&
        !track.mid &&
        !result.sessionDescription
      ) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      if (typeof track?.mid !== 'string' || !track.mid || track.mid === '0') throw new Error();
      session.mids.push(track.mid);
      if (!result.requiresImmediateRenegotiation) throw new Error();
      return this.forward(call, seat, result, 'offer');
    }
  }

  private forward(call: Call, seat: Seat, result: Result, type: 'answer' | 'offer') {
    if (this.active !== call) return;
    const description = result.sessionDescription;
    const track = result.tracks?.[0];
    if (
      result.tracks?.length !== 1 ||
      !track ||
      track.errorCode ||
      (type === 'answer' && track.mid !== undefined && track.mid !== '0') ||
      description?.type !== type ||
      typeof description.sdp !== 'string' ||
      !description.sdp
    )
      throw new Error();
    call.sessions[seat].stage = type === 'answer' ? 'connecting' : 'answer';
    this.send(seat, {
      type: 'voice-signal',
      link: call.link,
      signal: { type, sdp: description.sdp },
    });
  }

  private async renegotiate(call: Call, session: Session, sdp: string) {
    await this.request('PUT', `${session.id}/renegotiate`, {
      sessionDescription: { type: 'answer', sdp },
    });
    session.stage = 'live';
    if (call.sessions.every((s) => s.stage === 'live')) clearTimeout(call.timeout);
  }

  private fail(call: Call) {
    if (this.active !== call) return;
    this.close(call.link);
    for (const seat of seats)
      this.send(seat, { type: 'voice-signal', link: call.link, signal: { type: 'failed' } });
  }

  private async release(session: Session) {
    // A tracks/new in flight may still allocate a mid. Serialize teardown behind it.
    await session.pending;
    let pending = session.mids;
    for (let attempt = 0; attempt < 2 && pending.length; attempt++) {
      try {
        const { tracks } = await this.request('PUT', `${session.id}/tracks/close`, {
          tracks: pending.map((mid) => ({ mid })),
          force: true,
        });
        pending = pending.filter((mid) => {
          const track = tracks?.find((t) => t.mid === mid);
          return !track || (track.errorCode && track.errorCode !== 'close_track_error');
        });
      } catch {
        // Best effort. Both browsers also close their PeerConnections on revocation.
      }
    }
  }

  private async request(method: 'POST' | 'PUT', path: string, body?: object): Promise<Result> {
    const url = `https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(this.appId)}/sessions/${path}`;
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${this.secret}`, 'Content-Type': 'application/json' },
      // The Worker's 2026-10-01 compatibility date rejects 'error' before
      // sending. Never follow a redirect with the SFU secret. A 3xx fails below.
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error();
    if (response.status === 204) return {};
    const result = (await response.json()) as Result;
    if (!result || typeof result !== 'object' || Array.isArray(result) || result.errorCode)
      throw new Error();
    return result;
  }
}
