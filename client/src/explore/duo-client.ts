import type { Skills, TradeAction, TradeView } from './trades';
import type { CommsRequest, CommsEvent } from './comms';
import type { Command, Frame } from './duo';
import type { VillagerEvent, VillagerRequest } from './villagers';

export interface ProbeChannel {
  send: (id: number) => boolean;
  onEcho?: (id: number) => void;
}

export interface TradeChannel {
  send: (action: TradeAction) => boolean;
  latest?: TradeView;
  onEvent?: (view: TradeView, notice?: string) => void;
}

export interface NpcChannel {
  send: (request: VillagerRequest) => boolean;
  onEvent?: (event: VillagerEvent) => void;
  onDisconnect?: () => void;
}

export interface CommsChannel {
  voiceAvailable: boolean;
  send: (message: CommsRequest) => boolean;
  frame?: Frame;
  onFrame?: (frame: Frame) => void;
  onEvent?: (event: CommsEvent) => void;
  onDisconnect?: () => void;
  onReconnect?: () => void;
}

function recent<T>(previous: T[], next: T[]) {
  if (!previous.length && next.length <= 32) return next;
  if (!next.length && previous.length <= 32) return previous;
  return previous.concat(next).slice(-32);
}

/** Keep transitions and hits when several simulation ticks arrive between renders. */
export abstract class DuoClient {
  probe?: ProbeChannel;
  onReset?: () => void;
  npcs?: NpcChannel;
  trades?: TradeChannel;
  localMeals?(meals: Skills['meal'][]): void;
  comms?: CommsChannel;
  online?: { invitation?: string };
  private pending?: Frame;
  state: 'waiting' | 'connected' | 'unsupported' | 'full' | 'solo' = 'solo';
  onDrop?: (source: number, tile: Frame['me']['tile']) => void;

  abstract send(command: Command): void;
  abstract close(): void;

  get active() {
    return this.state === 'connected' || this.state === 'waiting';
  }

  protected receive(data: Frame) {
    const before = this.pending;
    if (before && before.me.below === data.me.below && !document.hidden) {
      data.events = recent(before.events, data.events);
      if (before.peer?.id === data.peer?.id && before.peer?.below === data.peer?.below)
        data.other = recent(before.other, data.other);
      data.dragons = recent(before.dragons, data.dragons);
      data.notice ??= before.notice;
    }
    this.pending = data;
  }

  take() {
    const frame = this.pending;
    this.pending = undefined;
    return frame;
  }
}
