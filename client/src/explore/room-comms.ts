import {
  chatRadii,
  VOICE_RADIUS,
  type CommsEvent,
  type CommsRequest,
  type VoiceMessage,
  type VoiceSignal,
} from './comms';
import type { Frame, PlayerView } from './duo';
import { distance } from './motion';
import type { Seat } from './room-protocol';

const CHAT_INTERVAL = 500;
const CHAT_LIMIT = 200;
const LINK_INTERVAL = 1000;

type Participant = Pick<PlayerView, 'id' | 'below' | 'tile' | 'selected'>;
type Stage = 'offer' | 'ready' | 'answer' | 'done';
type Link = {
  id: string;
  below: boolean;
  stage: [Stage, Stage];
};

export interface VoiceBackend {
  open(link: string): void;
  close(link: string): void;
  receive(seat: Seat, message: VoiceMessage): void;
}

function nearby(a: Participant, b: Participant, radius: number) {
  return a.below === b.below && distance(a.tile, b.tile) <= radius;
}

function clean(text: string) {
  if (typeof text !== 'string' || text.length > CHAT_LIMIT) return;
  const line = text
    .replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\u200b\u2060\ufeff]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  if (/[^\p{Cf}\s]/u.test(line)) return line;
}

// Validate the signalling envelope and rebuild it from allowed fields. The
// browser or SFU negotiates the codecs. Only one microphone may be published.
function signalFor(link: Link, seat: Seat, raw: VoiceSignal): VoiceSignal | undefined {
  if (!raw || typeof raw !== 'object') return;
  if (raw.type !== link.stage[seat]) return;
  if (raw.type === 'ready') {
    link.stage[seat] = 'answer';
    return { type: 'ready' };
  }
  if (raw.type !== 'offer' && raw.type !== 'answer') return;
  const { type, sdp } = raw;
  const subscribing = type === 'answer';
  if (
    typeof sdp !== 'string' ||
    sdp.length > (subscribing ? 8192 : 4096) ||
    !/^v=0\r?\n/.test(sdp) ||
    /[^\r\n\t -~]/.test(sdp)
  )
    return;
  const lines = sdp.trimEnd().split(/\r?\n/);
  if (lines.some((line) => !/^[a-z]=[\t -~]+$/.test(line))) return;
  const media = lines.filter((line) => line.startsWith('m='));
  if (media.length !== (subscribing ? 2 : 1) || media.some((line) => !line.startsWith('m=audio ')))
    return;
  if (type === 'offer' && !lines.includes('a=mid:0')) return;
  link.stage[seat] = type === 'offer' ? 'ready' : 'done';
  return { type, sdp };
}

/** Transient channels for an authenticated duo. A disconnected avatar can stay
 * in the simulation during the reconnect window, but never on a voice link. */
export class RoomComms {
  private readonly nextChat = [0, 0];
  private readonly enabled = new Set<Seat>();
  private link?: Link;
  private nextLink = 0;

  constructor(
    private readonly activePlayer: (seat: Seat) => Participant | undefined,
    private readonly send: (seat: Seat, message: CommsEvent) => void,
    private readonly backend?: VoiceBackend,
  ) {}

  get voiceAvailable() {
    return !!this.backend;
  }

  receive(seat: Seat, message: CommsRequest, now: number) {
    const player = this.activePlayer(seat);
    if (!player) return;
    const peer = seat === 0 ? 1 : 0;
    switch (message.type) {
      case 'chat': {
        if (now < this.nextChat[seat]) {
          return this.send(seat, {
            type: 'system',
            text: 'Espera un momento antes de volver a escribir.',
          });
        }
        this.nextChat[seat] = now + CHAT_INTERVAL;
        const text = clean(message.text);
        const { range } = message;
        if (!text || typeof range !== 'string' || !Object.hasOwn(chatRadii, range)) {
          return this.send(seat, {
            type: 'system',
            text: 'Mensaje no válido. Escribe entre 1 y 200 caracteres.',
          });
        }
        const other = this.activePlayer(peer);
        const heard = other && nearby(player, other, chatRadii[range]);
        const event: CommsEvent = {
          type: 'chat',
          from: player.id,
          selected: player.selected,
          text,
          range,
          delivered: heard ? 1 : 0,
        };
        this.send(seat, event);
        if (heard) this.send(peer, event);
        break;
      }
      case 'voice':
        if (message.enabled !== true) return this.disconnect(seat);
        if (!this.backend)
          return this.send(seat, {
            type: 'system',
            text: 'La voz de proximidad no está disponible en esta sala.',
          });
        this.enabled.add(seat);
        break;
      case 'voice-signal': {
        const link = this.link;
        if (!this.backend || !link || message.link !== link.id || !this.isActive(link.id)) return;
        const signal = signalFor(link, seat, message.signal);
        if (!signal) return;
        this.backend.receive(seat, { type: 'voice-signal', link: link.id, signal });
        break;
      }
    }
  }

  isActive(id: string) {
    const link = this.link;
    if (!link || link.id !== id) return false;
    const a = this.activePlayer(0);
    const b = this.activePlayer(1);
    return !!a && !!b && link.below === a.below && nearby(a, b, VOICE_RADIUS);
  }

  expectsSfuAnswer(seat: Seat) {
    return !!this.backend && this.link?.stage[seat] === 'answer';
  }

  disconnect(seat: Seat) {
    this.enabled.delete(seat);
    this.revoke();
  }

  private revoke() {
    if (!this.link) return;
    const { id } = this.link;
    this.link = undefined;
    this.backend?.close(id);
    for (const seat of [0, 1] as const) this.send(seat, { type: 'voice-link', link: null });
  }

  sync(frames: ReadonlyMap<Seat, Frame>, now: number) {
    if (!this.backend || this.enabled.size < 2) return;
    const a = frames.get(0)?.me;
    const b = frames.get(1)?.me;
    if (!a || !b || !nearby(a, b, VOICE_RADIUS)) return this.revoke();
    // Even a simultaneous stair transition invalidates the old floor's link.
    if (this.link?.below === a.below) return;
    this.revoke();
    if (now < this.nextLink) return;
    this.nextLink = now + LINK_INTERVAL;
    const id = crypto.randomUUID();
    this.link = {
      id,
      below: a.below,
      stage: ['offer', 'offer'],
    };
    this.backend.open(id);
    for (const seat of [0, 1] as const) {
      this.send(seat, {
        type: 'voice-link',
        link: id,
      });
    }
  }
}
