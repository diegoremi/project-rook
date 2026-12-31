import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import type { DuoClient } from './duo-client';
import type { Expedition } from './expedition';
import { HERO_FRAME } from './frames';
import { lairs, surface } from './havenreach';
import { remainingRespawn } from './local-respawns';
import { distance, type Tile } from './motion';
import { RoomNpcs, canHearVillager } from './room-npcs';
import { VillagerAudio } from './villager-audio';
import { VillagerPanel } from './villager-panel';
import { villagers, type Villager, type VillagerEvent, type VillagerRequest } from './villagers';
import './villager-field.css';

const size = surface.map.tilewidth;
const pixels = (p: Tile) => ({ x: tileToPixelX(p.x, size), y: tileToPixelY(p.y, size) });

function approach(npc: Villager, from: Tile) {
  const spots: Tile[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const tile = { x: npc.tile.x + dx, y: npc.tile.y + dy };
      if (
        (dx || dy) &&
        distance(tile, surface.stair) &&
        distance(tile, surface.landing) &&
        canHearVillager(npc, { tile, below: false }, 1)
      )
        spots.push(tile);
    }
  }
  const cost = (p: Tile) => Math.hypot(p.x - from.x, p.y - from.y);
  return spots.sort((a, b) => cost(a) - cost(b));
}

export class VillagerField {
  private readonly audio = new VillagerAudio();
  private readonly panel: VillagerPanel;
  private readonly caption = document.createElement('div');
  private readonly local?: RoomNpcs;
  private readonly actors = villagers.map((npc, i) => {
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'villager-label';
    label.id = 'npc-' + npc.id;
    label.hidden = true;
    label.setAttribute('aria-label', 'Hablar con ' + npc.name);
    label.title = npc.title;
    label.textContent = npc.name;
    label.onclick = () => this.visit(npc);
    document.getElementById('world')!.after(label);
    return { npc, label, frame: i * 3, body: undefined as Phaser.GameObjects.Image | undefined };
  });
  private pending?: { npc: Villager; until: number };
  private talking?: Villager;
  private last?: VillagerEvent;
  private ambient?: VillagerEvent;
  private speakingUntil = 0;
  private nextAction = 0;
  private timeout?: number;
  private queued?: number;

  constructor(
    private readonly duo: DuoClient,
    private readonly trip: Expedition,
    private readonly stop: () => void,
    private readonly notify: (message: string) => void,
    private readonly reduced: boolean,
  ) {
    this.caption.id = 'villager-caption';
    this.caption.setAttribute('role', 'status');
    this.caption.hidden = true;
    document.body.append(this.caption);
    this.panel = new VillagerPanel(
      {
        choose: (action) => this.send(action),
        close: () => this.close(true),
        mute: (value) => this.audio.setMuted(value),
        replay: () => {
          if (this.last) this.play(this.last);
        },
      },
      this.audio.muted,
    );
    if (duo.npcs) {
      duo.npcs.onEvent = (event) => this.receive(event);
      duo.npcs.onDisconnect = () => this.reset();
    } else if (!duo.online) this.local = new RoomNpcs();
  }

  mount(scene: Phaser.Scene) {
    for (const actor of this.actors) {
      const { x, y } = pixels(actor.npc.tile);
      scene.add.ellipse(x, y - 1, 31, 9, 0x321b10, 0.36).setDepth(y - 0.5);
      actor.body = scene.add
        .image(x, y, 'villagers', actor.frame)
        .setOrigin(0.5, 54 / HERO_FRAME)
        .setScale(1.16)
        .setDepth(y);
    }
  }

  unmount() {
    this.reset();
    this.local?.sync({ tile: this.trip.active.motion.tile, below: true }, performance.now());
    for (const actor of this.actors) {
      actor.label.hidden = true;
      actor.body = undefined; // Scene destroys all world objects on floor change.
    }
  }

  pick(point: Tile) {
    return this.actors.find(
      ({ body }) =>
        body && Math.abs(point.x - body.x) <= 19 && point.y >= body.y - 56 && point.y <= body.y + 4,
    )?.npc;
  }

  visit(npc?: Villager) {
    if (this.trip.below || this.panel.opened) return;
    if (!this.local && !this.duo.npcs) return this.notify('Recarga la página para conversar.');
    const { motion } = this.trip.active;
    const { tile } = motion;
    const target =
      npc ?? villagers.reduce((a, b) => (distance(a.tile, tile) <= distance(b.tile, tile) ? a : b));
    this.stop();
    if (!approach(target, tile).some((p) => motion.goTo(p.x, p.y))) {
      this.notify('No hay ruta hasta ' + target.name + '.');
      return;
    }
    this.pending = { npc: target, until: performance.now() + 15000 };
    if (motion.target) this.duo.send({ type: 'go', tile: motion.target });
  }

  cancel() {
    this.pending = undefined;
    if (this.talking && !this.panel.opened) this.close(true);
  }

  private send(action: VillagerRequest['action']) {
    if (!this.talking) return;
    const now = performance.now();
    clearTimeout(this.queued);
    // Keep the most recent tap if it lands inside the Worker's pacing window.
    if (action !== 'bye' && now < this.nextAction) {
      this.queued = window.setTimeout(() => this.send(action), Math.ceil(this.nextAction - now));
      return;
    }
    this.nextAction = now + 300;
    const request: VillagerRequest = { type: 'npc', id: this.talking.id, action };
    if (this.local) {
      const { motion, encounter } = this.trip.active;
      const reply = this.local.receive(
        { tile: motion.tile, below: this.trip.below, hero: encounter.battle.hero },
        request,
        now,
        this.duo.active ? lairs.some((_, i) => remainingRespawn(i) > 0) : this.trip.dragonDefeated,
      );
      if (reply) this.receive(reply);
    } else if (!this.duo.npcs?.send(request)) this.reset();
  }

  private receive(event: VillagerEvent) {
    if (event.line === 'ambient1' || event.line === 'ambient2') {
      // Project after the frame carrying the listener's updated position.
      if (!this.talking && !document.hidden) this.ambient = event;
      return;
    }
    const npc = this.talking;
    if (!npc || npc.id !== event.id || !npc.lines[event.line]) return;
    clearTimeout(this.timeout);
    if (event.line === 'bye') {
      this.close(false);
      this.ambient = event;
      return;
    }
    this.panel.show(npc.id, npc.lines[event.line]);
    this.play(event);
  }

  private play(event: VillagerEvent) {
    this.last = event;
    this.speakingUntil = performance.now() + 4200;
    this.audio.play(event);
  }

  private close(notifyServer: boolean) {
    const npc = this.talking;
    this.talking = undefined;
    this.panel.hide();
    clearTimeout(this.queued);
    clearTimeout(this.timeout);
    this.silence();
    if (npc && notifyServer) {
      const request = { type: 'npc', id: npc.id, action: 'bye' } as const;
      const { motion, encounter } = this.trip.active;
      this.local?.receive(
        { tile: motion.tile, below: this.trip.below, hero: encounter.battle.hero },
        request,
        performance.now(),
      );
      this.duo.npcs?.send(request);
      this.nextAction = performance.now() + 300;
    }
  }

  private silence() {
    this.audio.stop();
    this.caption.hidden = true;
    this.last = this.ambient = undefined;
  }

  private reset() {
    this.pending = undefined;
    this.close(false);
  }

  render(camera: Phaser.Cameras.Scene2D.Camera, time: number, ally?: Tile) {
    if (this.trip.below) return;
    const now = performance.now();
    const { motion } = this.trip.active;
    const me = { tile: motion.tile, below: false };
    const ambient = this.local?.sync(me, now) ?? this.ambient;
    this.ambient = undefined;
    if (this.talking && !canHearVillager(this.talking, me, 1)) this.close(true);
    if (this.pending) {
      const { npc, until } = this.pending;
      if (now > until) {
        this.pending = undefined;
        this.notify('No se pudo llegar a ' + npc.name + '.');
      } else if (
        !motion.moving &&
        !motion.target &&
        now >= this.nextAction &&
        canHearVillager(npc, me, 1)
      ) {
        this.pending = undefined;
        this.silence();
        motion.face(npc.tile);
        this.talking = npc;
        this.timeout = window.setTimeout(() => {
          this.close(true);
          this.notify('Sin respuesta. Intenta acercarte de nuevo.');
        }, 4500);
        this.send('talk');
      }
    }
    // An explicit visit goes straight to its greeting instead of cutting
    // a passing remark in half when the last few steps finish.
    if (ambient && !this.pending && !this.talking && !document.hidden) {
      const npc = villagers.find((v) => v.id === ambient.id);
      if (npc && canHearVillager(npc, me, 4)) {
        this.caption.textContent = npc.name + ' · ' + npc.lines[ambient.line];
        this.caption.hidden = false;
        this.play(ambient);
      }
    }
    const { width, height, scrollX, scrollY, zoom } = camera;
    const hero = pixels(motion.position);
    for (const { npc, body, label, frame } of this.actors) {
      if (!body) continue;
      const x = Math.round((body.x - scrollX - width / 2) * zoom + width / 2);
      // Don't put the name across a player or a companion's health bar.
      const overlaps = (feet: Tile, halfWidth: number, head: number) =>
        Math.abs(feet.x - body.x) < halfWidth + 33 / zoom &&
        feet.y >= body.y - 61 - 24 / zoom &&
        feet.y - head < body.y - 61;
      const below = overlaps(hero, 18, 56) || (ally && overlaps(ally, 45, 85));
      const y = Math.round(
        (body.y - scrollY - height / 2) * zoom + height / 2 + (below ? 29 : -61 * zoom),
      );
      label.hidden = x < 15 || x > width - 15 || y < 22 || y > height;
      if (!label.hidden)
        label.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%, -100%)';
      if (this.last?.id === npc.id && !this.talking) {
        if (now > this.speakingUntil || !canHearVillager(npc, me, 4)) this.silence();
        else {
          const { position } = motion;
          const dx = npc.tile.x - position.x;
          this.audio.spatial(
            Math.max(0.16, 1 - distance(position, npc.tile) * 0.18),
            Math.max(-1, Math.min(1, dx * 0.23)),
          );
        }
      }
      if (this.reduced) continue;
      const speaking = this.last?.id === npc.id && now < this.speakingUntil;
      const offset = speaking
        ? (Math.floor(time / 165) % 2) * 2
        : Number((time + frame * 431) % 4200 < 130);
      if (Number(body.frame.name) !== frame + offset) body.setFrame(frame + offset);
    }
  }

  dispose() {
    this.reset();
    if (this.duo.npcs) {
      this.duo.npcs.onEvent = undefined;
      this.duo.npcs.onDisconnect = undefined;
    }
    this.panel.dispose();
    this.audio.dispose();
    this.caption.remove();
    this.actors.forEach(({ label }) => label.remove());
  }
}
