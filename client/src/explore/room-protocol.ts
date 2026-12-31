import type { TradeAction, TradeView } from './trades';
import type { Command, Frame } from './duo';
import type { CommsEvent, CommsRequest } from './comms';
import type { Action } from './inventory-actions';
import type { VillagerEvent, VillagerRequest } from './villagers';

export type Seat = 0 | 1;
export type Join = {
  type: 'join';
  version: 1;
  token: string;
  create?: boolean;
  invite?: string;
};
export type ClientMessage =
  | Join
  | CommsRequest
  | { type: 'trade-ready' }
  | { type: 'trade'; revision: number; action: TradeAction }
  | { type: 'npc-ready' }
  | VillagerRequest
  | { type: 'command'; command: Command; seq?: number }
  | { type: 'probe'; id: number }
  | { type: 'inventory'; revision: number; action: Action }
  | { type: 'pong' };

type Snapshot = { inventory: string; revision: number };
export type RoomError = 'full' | 'invalid' | 'expired' | 'replaced' | 'unavailable' | 'slow';
export type ServerMessage =
  | CommsEvent
  | VillagerEvent
  | { type: 'trade'; view: TradeView; notice?: string }
  | ({
      type: 'welcome';
      seat: Seat;
      invite?: string;
      voiceAvailable?: boolean;
      npcs?: boolean;
      trades?: boolean;
      probe?: boolean;
    } & Snapshot)
  | { type: 'frame'; frame: Frame }
  | ({ type: 'inventory'; result?: 'ok' | 'invalid' | 'conflict' } & Snapshot)
  | { type: 'echo'; id: number }
  | { type: 'ping' }
  | { type: 'error'; reason: RoomError };

export const uuid = (id: unknown): id is string =>
  typeof id === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id);
