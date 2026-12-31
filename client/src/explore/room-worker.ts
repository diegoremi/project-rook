import type * as CF from '@cloudflare/workers-types';
import {
  uuid,
  type ClientMessage,
  type RoomError,
  type Seat,
  type ServerMessage,
} from './room-protocol';
import { RoomSession, type RoomSave } from './room-session';
import { RoomSfu } from './room-sfu';
import type { CommsEvent } from './comms';
import { RoomComms } from './room-comms';
import { RoomNpcs } from './room-npcs';

declare const WebSocketPair: typeof CF.WebSocketPair;
declare const Response: typeof CF.Response;
interface Bindings {
  ROOMS: CF.DurableObjectNamespace;
  SFU_APP_ID?: string;
  SFU_APP_SECRET?: string;
}

export default {
  fetch(request: CF.Request, env: Bindings) {
    const url = new URL(request.url);
    const room = /^\/api\/rooms\/([^/]+)$/.exec(url.pathname)?.[1];
    if (!uuid(room) || request.method !== 'GET' || url.search)
      return new Response(null, { status: 404 });
    if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response(null, { status: 426 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

const STEP = 50;
const PING = 10_000;
const TIMEOUT = 35_000;
const GRACE = 15_000;
const MAX_MESSAGES = 50;
const MAX_MESSAGE_LENGTH = 4096;
const MAX_SFU_ANSWER_LENGTH = 8192;

interface Connection {
  socket: CF.WebSocket;
  seat?: Seat;
  npcs?: RoomNpcs;
  trades?: boolean;
  busySites?: string;
  seen: number;
  reset: number;
  count: number;
  lastFrame?: string;
  nextProbe?: number;
  ack?: number;
}

// One SQLite-backed Durable Object per room. Synchronous writes keep the
// seat claim, drop and inventory checks atomic before their acknowledgements.
export class HavenreachRoom {
  private readonly sockets = new Set<Connection>();
  private readonly active = new Map<Seat, Connection>();
  private readonly away = new Map<Seat, number>();
  private room?: RoomSession;
  private readonly comms: RoomComms;
  private interval?: ReturnType<typeof setInterval>;
  private previous = 0;
  private ping = 0;

  constructor(
    private readonly ctx: CF.DurableObjectState,
    env: Bindings,
  ) {
    const send = (seat: Seat, message: CommsEvent) => {
      if (message.type === 'voice-signal' && !this.comms.isActive(message.link)) return;
      const c = this.active.get(seat);
      if (c) this.send(c, message);
    };
    const app = env.SFU_APP_ID?.trim();
    const secret = env.SFU_APP_SECRET?.trim();
    this.comms = new RoomComms(
      (seat) => (this.active.has(seat) ? this.room?.player(seat) : undefined),
      send,
      app && secret ? new RoomSfu(app, secret, send) : undefined,
    );
  }

  fetch() {
    if (this.sockets.size >= 6) return new Response(null, { status: 429 });
    const pair = new WebSocketPair();
    const server = pair[1];
    const now = Date.now();
    const c: Connection = { socket: server, seen: now, reset: now + 1000, count: 0 };
    this.sockets.add(c);
    server.accept();
    server.addEventListener('message', (event) => this.receive(c, event.data));
    server.addEventListener('close', () => this.disconnect(c));
    server.addEventListener('error', () => this.disconnect(c));
    const handshake = setTimeout(() => {
      if (c.seat === undefined) this.disconnect(c, 'invalid');
    }, 5000);
    server.addEventListener('close', () => clearTimeout(handshake));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private send(c: Connection, message: ServerMessage) {
    if (c.socket.readyState === 1) c.socket.send(JSON.stringify(message));
  }

  private disconnect(c: Connection, reason?: RoomError) {
    if (!this.sockets.delete(c)) return;
    const seat = c.seat;
    if (seat !== undefined && this.active.get(seat) === c) {
      this.active.delete(seat);
      this.comms.disconnect(seat);
      this.room?.command(seat, { type: 'stop' });
      if (this.room?.cancelTrade(seat)) this.tradeViews(Date.now());
      this.away.set(seat, Date.now() + GRACE);
    }
    if (c.socket.readyState === 1) {
      if (reason) this.send(c, { type: 'error', reason });
      c.socket.close(reason ? 4000 : 1000);
    }
  }

  private receive(c: Connection, raw: unknown) {
    if (!this.sockets.has(c)) return;
    const now = Date.now();
    if (now >= c.reset) {
      c.reset = now + 1000;
      c.count = 0;
    }
    if (++c.count > MAX_MESSAGES) return this.disconnect(c, 'slow');
    if (typeof raw !== 'string' || raw.length > MAX_SFU_ANSWER_LENGTH)
      return this.disconnect(c, 'invalid');
    let message: ClientMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return this.disconnect(c, 'invalid');
    }
    if (!message || typeof message !== 'object') return this.disconnect(c, 'invalid');
    c.seen = now;
    const seat = c.seat;
    // Only a negotiated SFU answer has both publishing and receiving media lines.
    if (
      raw.length > MAX_MESSAGE_LENGTH &&
      !(
        seat !== undefined &&
        this.comms.expectsSfuAnswer(seat) &&
        message.type === 'voice-signal' &&
        message.signal?.type === 'answer'
      )
    )
      return this.disconnect(c, 'invalid');
    if (seat === undefined) {
      if (message.type !== 'join') return this.disconnect(c, 'invalid');
      const storage = this.ctx.storage.kv;
      this.room ??= new RoomSession(storage.get<RoomSave>('room'), now, (save) =>
        storage.put('room', save),
      );
      const reply = this.room.join(message);
      if (typeof reply === 'string') return this.disconnect(c, reply);
      c.seat = reply.seat;
      const former = this.active.get(reply.seat);
      if (former) this.comms.disconnect(reply.seat);
      this.active.set(reply.seat, c);
      if (former) {
        this.disconnect(former, 'replaced');
        if (this.room.cancelTrade(reply.seat)) this.tradeViews(now);
      }
      this.away.delete(reply.seat);
      this.send(c, {
        ...reply,
        voiceAvailable: this.comms.voiceAvailable,
        npcs: true,
        trades: true,
        probe: true,
      });
      if (!this.interval) {
        this.previous = now;
        this.ping = now + PING;
        this.interval = setInterval(() => this.tick(), STEP);
      }
      return;
    }
    if (!this.room || this.active.get(seat) !== c) return this.disconnect(c, 'replaced');
    switch (message.type) {
      case 'pong':
        return;
      case 'probe':
        // Only reflect the small opaque ID, privately and outside the tick.
        if (Number.isSafeInteger(message.id) && message.id > 0 && now >= (c.nextProbe ?? 0)) {
          c.nextProbe = now + 1000;
          this.send(c, { type: 'echo', id: message.id });
        }
        return;
      case 'trade-ready':
        if (!c.trades) {
          c.trades = true;
          this.tradeViews(now, seat);
        }
        return;
      case 'trade': {
        if (!c.trades) return;
        const result = this.room.trade(seat, message.revision, message.action, now);
        if (result.changed) this.broadcastInventory();
        this.tradeViews(now, seat, result.notice);
        return;
      }
      case 'npc-ready':
        // Older clients dispatch unknown events to voice. Don't send any
        // ambient cues until this socket has acknowledged support.
        c.npcs ??= new RoomNpcs();
        return;
      case 'npc': {
        const player = this.room.player(seat);
        if (player) {
          const reply = c.npcs?.receive(player, message, now, this.room.dragonDefeated(now));
          if (reply) this.send(c, reply);
        }
        return;
      }
      case 'chat':
      case 'voice':
      case 'voice-signal':
        this.comms.receive(seat, message, now);
        return;
      case 'command': {
        const { seq } = message;
        if (seq !== undefined && (!Number.isSafeInteger(seq) || seq <= (c.ack ?? 0)))
          return this.disconnect(c, 'invalid');
        if (!this.room.command(seat, message.command)) return this.disconnect(c, 'invalid');
        if (seq !== undefined) c.ack = seq;
        return;
      }
      case 'inventory': {
        const result = this.room.inventory(seat, message.revision, message.action);
        this.send(c, { type: 'inventory', result, ...this.room.snapshot(seat) });
        if (result === 'ok') this.broadcastInventory(seat);
        return;
      }
      default:
        return this.disconnect(c, 'invalid');
    }
  }

  // A job's deadline, bite and feedback are private. The other explorer
  // only needs a new list when a shared location changes occupancy.
  private tradeViews(now: number, actor?: Seat, notice?: string) {
    for (const [seat, c] of this.active) {
      if (!c.trades) continue;
      const view = this.room!.tradeView(seat, now);
      if (!view) continue;
      const busy = view.busy.join(',');
      if (seat !== actor && busy === c.busySites) continue;
      c.busySites = busy;
      this.send(c, { type: 'trade', view, notice: seat === actor ? notice : undefined });
    }
  }

  private broadcastInventory(except?: Seat) {
    for (const [seat, c] of this.active) {
      if (seat !== except) this.send(c, { type: 'inventory', ...this.room!.snapshot(seat) });
    }
  }

  private tick() {
    const now = Date.now();
    for (const [seat, until] of this.away) {
      if (now < until) continue;
      this.room!.leave(seat);
      this.away.delete(seat);
    }
    if (!this.active.size && !this.away.size) {
      clearInterval(this.interval);
      this.interval = undefined;
      this.room = undefined;
      return;
    }
    if (now >= this.ping) {
      this.ping = now + PING;
      for (const c of this.active.values()) {
        if (now - c.seen > TIMEOUT || c.socket.readyState !== 1) this.disconnect(c);
        else this.send(c, { type: 'ping' });
      }
    }
    const elapsed = Math.max(0, Math.min(250, now - this.previous));
    this.previous = now;
    const { frames, changed, work } = this.room!.tick(elapsed, now);
    if (changed) this.broadcastInventory();
    if (work) for (const [seat, result] of work) this.tradeViews(now, seat, result.notice);
    for (const [seat, c] of this.active) {
      const frame = frames.get(seat);
      if (!frame || c.socket.readyState !== 1) continue;
      if (c.socket.bufferedAmount > 512 * 1024) {
        this.disconnect(c, 'slow');
        continue;
      }
      // An accepted command may have no visible effect (e.g. a blocked
      // step). Include the latest private ack in duplicate detection so
      // prediction can settle on that tick, then suppress idle frames again.
      frame.ack = c.ack ?? 0;
      const encoded = JSON.stringify({ type: 'frame', frame } satisfies ServerMessage);
      // An identical hit is still an event. Only suppress unchanged idle state.
      if (
        !frame.events.length &&
        !frame.other.length &&
        !frame.dragons.length &&
        !frame.notice &&
        c.lastFrame === encoded
      )
        continue;
      c.lastFrame = encoded;
      c.socket.send(encoded);
      const ambient = c.npcs?.sync(frame.me, now);
      if (ambient) this.send(c, ambient);
    }
    this.comms.sync(frames, now);
  }
}
