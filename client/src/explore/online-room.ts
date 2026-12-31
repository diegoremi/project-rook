import { DuoClient } from './duo-client';
import type { Command } from './duo';
import type { Action } from './inventory-actions';
import { InventoryStore, type Result } from './inventory-store';
import { Loot } from './loot';
import type { ClientMessage, Join, RoomError, ServerMessage } from './room-protocol';

type InventoryMessage = Extract<ServerMessage, { type: 'inventory' | 'welcome' }>;
export type Connection = 'connected' | 'retrying' | RoomError;

// Room inventory is only ever read from this seat's socket. Never fall back to
// the private demo's HTTP endpoint, BroadcastChannel or browser save.
class OnlineInventory extends InventoryStore {
  private version = -1;
  get tradeRevision() {
    return this.version;
  }
  private changed = false;
  private notify?: () => void;
  private awaiting?: { resolve: (result: Result) => void; reject: () => void };

  constructor(private readonly sendAction: (message: ClientMessage) => boolean) {
    super(new Loot(), true);
  }

  override watch(refresh: () => void, signal: AbortSignal) {
    if (signal.aborted) return;
    this.notify = refresh;
    signal.addEventListener('abort', () => {
      this.notify = undefined;
    });
  }

  override async refresh() {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  update(data: InventoryMessage) {
    if (data.revision > this.version) {
      const loot = Loot.restore(data.inventory);
      if (!loot) throw Error('Invalid room inventory');
      this.loot = loot;
      this.version = data.revision;
      this.changed = true;
      this.notify?.();
    }
    // A change broadcast by the other player is never an acknowledgement.
    if (data.type === 'inventory' && data.result) {
      this.awaiting?.resolve(data.result);
      this.awaiting = undefined;
    }
  }

  override commit(action: Action): Promise<Result> {
    if (action.type === 'drop' || this.awaiting) return Promise.resolve('invalid');
    return new Promise((resolve, reject) => {
      this.awaiting = { resolve, reject };
      if (!this.sendAction({ type: 'inventory', revision: this.version, action }))
        this.disconnect();
    });
  }

  disconnect() {
    // A lost acknowledgement is resolved by the next welcome snapshot. Never
    // replay an inventory transfer that the server could already have applied.
    this.awaiting?.reject();
    this.awaiting = undefined;
  }
}

const WATCHDOG = 20_000;
const DELAYS = [500, 1000, 2000, 4000, 8000];

export class OnlineRoom extends DuoClient {
  override online: { invitation?: string } = {};
  readonly store = new OnlineInventory((message) => this.ready && this.write(message));
  private socket?: WebSocket;
  private timer?: number;
  private ready = false;
  private supportsComms = false;
  private supportsNpcs = false;
  private supportsTrades = false;
  private sequence = 0;
  private attempts = 0;
  private lastMessage = 0;
  private readonly lifecycle = new AbortController();

  constructor(
    readonly id: string,
    private join: Join,
    private readonly status: (state: Connection) => void,
  ) {
    super();
    this.state = 'waiting';
    const { signal } = this.lifecycle;
    window.addEventListener('pagehide', () => this.close(), { signal });
  }

  connect() {
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(scheme + '//' + location.host + '/api/rooms/' + this.id);
    this.socket = socket;
    this.lastMessage = Date.now();
    this.timer = window.setInterval(() => {
      if (Date.now() - this.lastMessage > WATCHDOG) this.disconnected();
    }, 5000);
    socket.onopen = () => this.write(this.join);
    socket.onclose = () => this.disconnected();
    socket.onmessage = ({ data }) => {
      this.lastMessage = Date.now();
      let message: ServerMessage;
      try {
        message = JSON.parse(data);
      } catch {
        this.disconnected('invalid');
        return;
      }
      this.accept(message);
    };
  }

  private accept(data: ServerMessage) {
    if (data.type === 'ping') return void this.write({ type: 'pong' });
    if (data.type === 'error') return this.disconnected(data.reason);
    if (data.type === 'welcome' || data.type === 'inventory') {
      try {
        this.store.update(data);
      } catch {
        return this.disconnected('unavailable');
      }
      if (data.type === 'inventory') return;
      this.online.invitation =
        data.seat === 0 && data.invite
          ? location.origin + location.pathname + '#sala=' + this.id + '&invitar=' + data.invite
          : undefined;
      this.join = { type: 'join', version: 1, token: this.join.token };
      this.ready = true;
      this.attempts = 0;
      // Older workers reject unknown message types. Probe only when offered.
      if (data.probe === true) {
        this.probe = { send: (id) => this.ready && this.write({ type: 'probe', id }) };
      }
      this.supportsTrades = data.trades === true;
      if (this.supportsTrades) {
        this.trades ??= {
          send: (action) =>
            this.ready &&
            this.supportsTrades &&
            this.write({ type: 'trade', action, revision: this.store.tradeRevision }),
        };
        this.write({ type: 'trade-ready' });
      }
      this.supportsNpcs = data.npcs === true;
      if (this.supportsNpcs) {
        this.npcs ??= {
          send: (message) => this.ready && this.supportsNpcs && this.write(message),
        };
        this.write({ type: 'npc-ready' });
      }
      this.supportsComms = typeof data.voiceAvailable === 'boolean';
      if (this.supportsComms && !this.comms) {
        this.comms = {
          voiceAvailable: data.voiceAvailable === true,
          send: (message) => this.ready && this.supportsComms && this.write(message),
        };
      } else if (this.comms) {
        this.comms.voiceAvailable = data.voiceAvailable === true;
        this.comms.onReconnect?.();
      }
      this.status('connected');
      return;
    }
    if (!this.ready) return;
    if (data.type === 'trade') {
      if (this.trades && this.supportsTrades) {
        this.trades.latest = data.view;
        this.trades.onEvent?.(data.view, data.notice);
      }
      return;
    }
    if (data.type === 'echo') return this.probe?.onEcho?.(data.id);
    if (data.type === 'npc') return this.npcs?.onEvent?.(data);
    if (data.type === 'frame') {
      const frame = data.frame;
      this.state = frame.peer ? 'connected' : 'waiting';
      if (frame.peer) this.online.invitation = undefined;
      this.receive(frame);
      if (this.comms) {
        this.comms.frame = frame;
        this.comms.onFrame?.(frame);
      }
    } else this.comms?.onEvent?.(data);
  }

  override send(command: Command) {
    if (!this.ready || command.type === 'gear') return;
    if (command.type === 'select')
      command = { type: 'select', index: command.index, gear: { attack: 0, defense: 0, speed: 0 } };
    const seq = this.sequence + 1;
    if (this.write({ type: 'command', command, seq })) this.sequence = seq;
  }

  private write(message: ClientMessage) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private release() {
    this.ready = false;
    this.sequence = 0;
    this.probe = undefined;
    if (this.trades) this.trades.latest = undefined;
    this.take();
    this.onReset?.();
    this.npcs?.onDisconnect?.();
    if (this.comms) {
      this.comms.frame = undefined;
      this.comms.onDisconnect?.();
    }
    this.online.invitation = undefined;
    this.store.disconnect();
    window.clearInterval(this.timer);
    if (this.socket) {
      this.socket.onmessage = this.socket.onopen = this.socket.onclose = null;
      this.socket.close();
      this.socket = undefined;
    }
  }

  private disconnected(reason?: RoomError) {
    this.release();
    if (reason && reason !== 'unavailable') return this.status(reason);
    if (this.attempts >= DELAYS.length) return this.status('unavailable');
    this.status('retrying');
    this.timer = window.setTimeout(() => this.connect(), DELAYS[this.attempts++]);
  }

  override close() {
    this.lifecycle.abort();
    this.release();
  }
}
