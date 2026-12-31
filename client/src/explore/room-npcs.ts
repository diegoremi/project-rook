import type { PlayerView } from './duo';
import { terrain } from './havenreach';
import { distance, hasSight, type Tile } from './motion';
import {
  villagers,
  type VillagerEvent,
  type VillagerLine,
  type VillagerRequest,
} from './villagers';

type Listener = Pick<PlayerView, 'tile' | 'below'>;
type Visitor = Listener & { hero: Pick<PlayerView['hero'], 'hp' | 'maxHp'> };
const open = (x: number, y: number) => terrain.canStandAt(x, y);

// The speaker's own tile may be blocked. Check the path out to the listener.
export function canHearVillager(npc: { tile: Tile }, me: Listener, range: number) {
  return !me.below && distance(npc.tile, me.tile) <= range && hasSight(npc.tile, me.tile, open);
}

const greetings = ['hello1', 'return', 'hello2', 'return'] as const;
const AMBIENT_INTERVAL = 45_000;
const QUIET = 10_000;
const PACE = 250;

// One instance per connection. Only line identifiers leave this object, never
// conversation history, text, audio, or player-supplied state.
export class RoomNpcs {
  private readonly speakers = villagers.map(({ id, tile }) => ({
    id,
    tile,
    visits: 0,
    topics: { topic1: false, topic2: false, topic3: false },
    nextAmbient: 0,
    second: false,
  }));
  private current?: (typeof this.speakers)[number];
  private previous?: Tile;
  private quietUntil = 0;
  private nextReply = 0;

  sync(me: Listener, now: number): VillagerEvent | undefined {
    const previous = this.previous;
    if (!me.below && previous && !distance(previous, me.tile)) return;
    this.previous = me.below ? undefined : me.tile;
    if (this.current) {
      if (canHearVillager(this.current, me, 1)) return;
      this.current = undefined;
      this.quietUntil = now + QUIET;
    }
    if (me.below || !previous || now < this.quietUntil) return;

    // Trigger on approach, never by idling next to a speaker. Resolve ties in
    // map order and keep all other speakers silent for this listener.
    let closest;
    let best = 5;
    for (const npc of this.speakers) {
      if (now < npc.nextAmbient) continue;
      const d = distance(npc.tile, me.tile);
      if (d >= best || !canHearVillager(npc, me, 4)) continue;
      if (
        d >= distance(npc.tile, previous) &&
        canHearVillager(npc, { tile: previous, below: false }, 4)
      )
        continue;
      closest = npc;
      best = d;
    }
    if (!closest) return;
    this.quietUntil = now + QUIET;
    closest.nextAmbient = now + AMBIENT_INTERVAL;
    closest.second = !closest.second;
    return { type: 'npc', id: closest.id, line: closest.second ? 'ambient1' : 'ambient2' };
  }

  receive(
    me: Visitor,
    request: VillagerRequest,
    now: number,
    dragonDefeated = false,
  ): VillagerEvent | undefined {
    const { id, action } = request;
    const npc = this.speakers.find((speaker) => speaker.id === id);
    if (!npc || !canHearVillager(npc, me, 1) || Object.keys(request).length !== 3) return;
    if (action !== 'talk' && this.current !== npc) return;
    if (action !== 'bye' && now < this.nextReply) return;

    let line: VillagerLine;
    switch (action) {
      case 'talk':
        this.current = npc;
        if (me.hero.hp * 2 <= me.hero.maxHp) line = 'wounded';
        else if (dragonDefeated) line = 'victory';
        else line = greetings[npc.visits % greetings.length];
        npc.visits++;
        break;
      case 'topic1':
      case 'topic2':
      case 'topic3':
        line = `${action}${npc.topics[action] ? 'b' : 'a'}`;
        npc.topics[action] = !npc.topics[action];
        break;
      case 'bye':
        this.current = undefined;
        line = 'bye';
        break;
      default:
        return;
    }
    this.quietUntil = now + QUIET;
    this.nextReply = now + PACE;
    return { type: 'npc', id, line };
  }
}
