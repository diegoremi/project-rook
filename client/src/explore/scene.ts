import { Remains } from './remains';
import { GroundField, preloadGround } from './ground-field';
import { GroundInput, withinReach } from './ground-input';
import type { GroundRef } from './ground';
import { Expedition } from './expedition';
import type { InventoryStore } from './inventory-store';
import { Bags } from './bags';
import { DragonField } from './dragon-field';
import { Stairway } from './stairway';
import stairUrl from './art/stairs.png';
import dragonUrl from './art/wyrms.png';
import partsUrl from './art/dragon-parts.webp';
import { SkillEffects } from './skill-effects';
import { TrainingField } from './training-field';
import { Spellbar } from './spellbar';
import Phaser from 'phaser';
import { pixelToTileX, pixelToTileY, tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import { buildWorld, preloadWorld } from './landscape';
import atlasUrl from './art/heroes.png';
import pointerUrl from './art/pointer.svg?no-inline';
import { surface, cavern, practice, lairs } from './havenreach';
import { frameFor } from './frames';

import { Hud } from './hud';
import { Companion } from './companion';
import type { DuoClient } from './duo-client';
import { DuoPanel } from './duo-panel';
import { ALLY, type TrainingEvent } from './training';
import type { Frame } from './duo';

const TILE = surface.map.tilewidth;
const FRAME = 56;
const TOP_CLEARANCE = 120;
const BOTTOM_CLEARANCE = 220;
const CASTER = ALLY + 1;

export class Exploration extends Phaser.Scene {
  constructor(
    private readonly store: InventoryStore,
    private readonly duo: DuoClient,
  ) {
    super('Havenreach');
  }

  private syncGear() {
    const stats = this.bags.stats;
    this.encounter.battle.setGear(stats);
    this.motion.setSpeed(stats.speed);
    this.duo.send({ type: 'gear', gear: stats });
  }

  private expedition = new Expedition(() => this.bags.corpses);
  private remains?: Remains;
  private ground!: GroundInput;
  private pendingGround?: { ref: GroundRef; inspect: boolean };
  private get motion() {
    return this.expedition.active.motion;
  }
  private get encounter() {
    return this.expedition.active.encounter;
  }
  private get world() {
    return this.expedition.active.world;
  }
  private get width() {
    return this.world.map.width * TILE;
  }
  private get height() {
    return this.world.map.height * TILE;
  }
  private stair!: Stairway;
  private bags!: Bags;
  private effects!: SkillEffects;
  private field!: TrainingField | DragonField;
  private bar!: Spellbar;
  private pose = 0;
  private hurt = 0;
  private hud!: Hud;
  private panel!: DuoPanel;
  private companion!: Companion;
  private frame?: Frame;
  private hero!: Phaser.GameObjects.Image;
  private pointer!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Ellipse;
  private target!: Phaser.GameObjects.Graphics;
  private grid!: Phaser.GameObjects.Graphics;
  private rejectedUntil = 0;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private reveal!: (x: number, y: number) => void;
  private ready = false;
  private lastFrame = -1;
  private lastOverlay = '';

  public preload(): void {
    preloadWorld(this);
    preloadGround(this);
    this.load.image('dragon-parts', partsUrl);
    this.load.spritesheet('wyrms', dragonUrl, { frameWidth: 224, frameHeight: 224 });
    this.load.spritesheet('stairs', stairUrl, { frameWidth: 96, frameHeight: 96 });
    this.load.spritesheet('heroes', atlasUrl, { frameWidth: FRAME, frameHeight: FRAME });
    this.load.svg('pointer', pointerUrl);
  }

  public create(): void {
    const loading = document.querySelector<HTMLElement>('#loading')!;
    if (
      ![
        'heroes',
        'ground-gear',
        'ground-loot',
        'pointer',
        'wyrms',
        'dragon-parts',
        'stairs',
        ...[...surface.atlases, ...cavern.atlases].map((set) => set.name),
      ].every((key) => this.textures.exists(key))
    ) {
      loading.textContent = 'No se pudo cargar el mapa. Recarga la página para reintentar.';
      return;
    }
    this.bags = new Bags(
      (message) => this.bar.notify(message),
      this.store,
      () => {
        this.syncGear();
        this.ground.sync(this.store.loot.ground);
      },
    );
    if (!this.duo.online) {
      lairs.forEach((_, i) => {
        try {
          const readyAt = Number(localStorage.getItem('project-rook.respawn.' + i));
          this.expedition.restoreRespawn(i, readyAt - Date.now());
        } catch {
          /* In-memory timers work if browser storage is disabled. */
        }
      });
      this.duo.onDrop = (source, tile) => this.bags.drop(source, tile);
    }
    const follow = () => this.duo.send({ type: 'follow' });
    const auto = () => this.duo.send({ type: 'auto' });
    this.panel = new DuoPanel(
      { follow, auto, support: () => this.focusSupport('ally') },
      this.duo.online,
    );
    this.hud = new Hud(this.motion, {
      follow,
      auto,
      steer: this.duo.active
        ? (x, y) => {
            if (x || y) {
              this.pendingGround = undefined;
              this.expedition.cancel();
            }
            this.duo.send({ type: 'steer', x, y });
          }
        : undefined,
      cast: (slot) => this.cast(slot),
      support: (recipient) => this.focusSupport(recipient),
      select: (i) => {
        this.encounter.select(i);
        this.bags.select(i);
        this.duo.send({ type: 'select', index: i, gear: this.bags.stats });
        this.encounter.battle.drain();
        this.effects.clear();
        this.pose = this.hurt = 0;
        this.bar.update(0, this.encounter.target, this.encounter.supportTarget);
      },
      cancel: () => {
        this.duo.send({ type: 'stop' });
        this.pendingGround = undefined;
        this.expedition.cancel();
      },
      stairs: () => this.goStairs(),
      backpack: () => this.bags.toggle(),
      dragon: (i) => this.dragon(i),
    });
    this.mountFloor();
    this.scale.on('resize', this.fit, this);
    this.input.on('pointerdown', this.walkTo, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.fit, this);
      this.input.off('pointerdown', this.walkTo, this);
      this.hud.dispose();
      this.panel.dispose();
      this.duo.close();
      this.ground.dispose();
      this.bags.dispose();
    });
    this.ready = true;
    this.update(0, 0);
    loading.hidden = true;
  }

  private mountFloor() {
    this.lastFrame = -1;
    this.pose = this.hurt = this.rejectedUntil = 0;
    this.hud.setFloor(this.motion, this.expedition.below);
    this.syncGear();
    this.bar = new Spellbar(this.encounter.battle, (i) => this.cast(i));
    this.reveal = buildWorld(this, this.world);
    const floor = Number(this.expedition.below);
    this.ground = new GroundInput(
      this,
      this.bags,
      new GroundField(this, floor),
      floor,
      (ref) => withinReach(this.world, this.motion.tile, ref),
      (ref, inspect) => this.visitGround(ref, inspect),
      (message) => this.bar.notify(message),
    );
    this.ground.sync(this.store.loot.ground);
    this.stair = new Stairway(this, this.world.stair, this.expedition.below);
    this.remains = this.expedition.below ? new Remains(this, this.height + 4) : undefined;
    this.field = this.expedition.below
      ? new DragonField(this, this.height + 5, this.reduced)
      : new TrainingField(this, this.height + 4, this.reduced);
    this.companion = new Companion(this, this.height + 5, this.reduced);
    this.effects = new SkillEffects(this, this.reduced, this.height + 6, (i) =>
      i === ALLY
        ? this.companion.feet()
        : i === CASTER
          ? { x: this.hero.x, y: this.hero.y, body: this.hero }
          : this.field.feet(i),
    );
    this.grid = this.makeGrid().setDepth(this.height + 1);
    this.target = this.add
      .graphics()
      .setDepth(this.height + 2)
      .setVisible(false);
    this.shadow = this.add.ellipse(0, 0, 31, 9, 0x321b10, 0.36);
    this.hero = this.add
      .image(0, 0, 'heroes', 0)
      .setOrigin(0.5, 54 / FRAME)
      .setScale(1.16);
    this.pointer = this.add
      .image(0, 0, 'pointer')
      .setScale(0.87)
      .setDepth(this.height + 3);
    this.cameras.main.setBounds(0, 0, this.width, this.height);
    this.fit();
  }

  private changeFloor() {
    if (!this.duo.active) this.hud.stop();
    this.pendingGround = undefined;
    this.ground.dispose();
    this.bags.close();
    this.effects.clear();
    for (const obj of this.children.getChildren().slice()) obj.destroy();
    this.expedition.changeFloor();
    this.mountFloor();
    if (!this.reduced) this.cameras.main.fadeIn(240, 12, 7, 8);
  }

  private goStairs() {
    this.hud.stop();
    this.bags.close();
    if (this.duo.active) return this.duo.send({ type: 'stairs' });
    if (!this.expedition.useStairs()) this.bar.notify('No hay ruta a la escalera');
  }

  private dragon(index: number) {
    const { battle } = this.encounter;
    if (!this.expedition.below || !battle.targets[index]) return;
    if (battle.targets[index].hp) {
      this.bags.close();
      if (this.frame?.peer) return this.duo.send({ type: 'auto', target: index });
      this.cast(0, index);
    } else {
      const body = this.expedition.closestBody(index);
      if (body) this.collect(body.id);
    }
  }

  private collect(id: number) {
    this.hud.stop();
    if (!this.expedition.approachBody(id)) this.bar.notify('No hay ruta al cadáver');
    else if (this.motion.target) this.duo.send({ type: 'go', tile: this.motion.target });
  }

  private visitGround(ref: GroundRef, inspect: boolean) {
    this.hud.stop();
    if (withinReach(this.world, this.motion.tile, ref)) {
      this.motion.face(ref.tile);
      this.bags.openGround(ref, inspect);
      return;
    }
    // Approach an adjacent accessible square instead of standing on the item.
    const { x, y } = ref.tile;
    const spots = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const spot = { x: x + dx, y: y + dy };
        if (
          withinReach(this.world, spot, ref) &&
          (spot.x !== this.world.stair.x || spot.y !== this.world.stair.y)
        )
          spots.push(spot);
      }
    const cost = (p: typeof ref.tile) =>
      Math.hypot(p.x - this.motion.tile.x, p.y - this.motion.tile.y);
    spots.sort((a, b) => cost(a) - cost(b));
    if (spots.some((p) => this.motion.goTo(p.x, p.y))) {
      this.pendingGround = { ref, inspect };
      if (this.motion.target) this.duo.send({ type: 'go', tile: this.motion.target });
    } else this.bar.notify('No hay ruta al objeto.');
  }

  private fit(): void {
    const { width, height } = this.scale.gameSize;
    this.cameras.main.setZoom(
      Math.max(
        width / this.width,
        height / this.height,
        width / (this.expedition.below ? 1160 : 948),
        height / (this.expedition.below ? 830 : 675),
        this.expedition.below
          ? Math.min(1.12, width / 510, height / 535)
          : Math.min(1.25, width / 510),
      ),
    );
  }

  private makeGrid(): Phaser.GameObjects.Graphics {
    const { terrain } = this.world;
    const grid = this.add.graphics().setVisible(false);
    grid.lineStyle(1, 0x1e180c, 0.34).fillStyle(0x180d20, 0.43);
    for (let x = 0; x < terrain.getWidth(); x++) {
      for (let y = 0; y < terrain.getHeight(); y++) {
        if (terrain.isBlocked(x, y)) grid.fillRect(x * TILE, y * TILE, TILE, TILE);
        else grid.strokeRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    return grid;
  }

  private focusSupport(choice: 'self' | 'partner' | 'toggle' | 'ally' | 'dummy') {
    const { partner, ally, selected } = this.encounter.battle;
    if (this.hud.paused || selected !== 1 || (partner < 0 && !ally)) return;
    const self = choice === 'self' || (choice === 'toggle' && this.encounter.supportTarget >= 0);
    const target = self ? -1 : choice === 'dummy' || !ally ? partner : ALLY;
    if (this.duo.active) this.duo.send({ type: 'focus', target });
    else this.hud.stop();
    this.encounter.focusSupport(target);
    this.bar.update(0, this.encounter.target, this.encounter.supportTarget);
  }

  private cast(slot: number, target?: number): void {
    if (!this.ready || this.hud.paused) return;
    const skill = this.encounter.battle.skills[slot];
    if (
      skill?.targeting === 'attack' ||
      (skill?.targeting === 'support' && this.encounter.supportTarget >= 0)
    ) {
      if (!this.duo.active) this.hud.stop();
      // Repeating the last attack after a kill should not start a march to
      // a different chamber before the player has collected the drops.
      if (skill?.targeting === 'attack' && target === undefined && this.expedition.below) {
        const nearestBody = this.encounter.battle.targets.findIndex(
          ({ hp, tile }) =>
            !hp &&
            Math.max(
              Math.abs(tile.x - this.motion.tile.x),
              Math.abs(tile.y - this.motion.tile.y),
            ) <= 7,
        );
        if (nearestBody !== -1) {
          this.bar.notify(
            this.expedition.closestBody(nearestBody)
              ? 'Toca el cuerpo para recoger el botín'
              : 'El dragón volverá pronto',
          );
          return;
        }
      }
    }
    if (this.duo.active) {
      // Keep the intended ally even if they take the stairs before this message arrives.
      if (skill?.targeting === 'support') target = this.encounter.supportTarget;
      return this.duo.send({ type: 'cast', slot, target });
    }
    const feedback = this.encounter.request(slot, target);
    this.bar.notify(feedback);
    this.bar.update(0, this.encounter.target, this.encounter.supportTarget);
  }

  private walkTo(pointer: Phaser.Input.Pointer): void {
    if (this.hud.paused || pointer.rightButtonDown()) return;
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (this.bags.placing) {
      this.ground.place({
        side: 'ground',
        id: Number(this.expedition.below),
        tile: { x: pixelToTileX(point.x, TILE), y: pixelToTileY(point.y, TILE) },
      });
      return;
    }
    if (this.hud.selected === 1 && this.companion.pick(point)) return this.focusSupport('ally');
    if (this.stair.pick(point)) return this.goStairs();
    const picked = this.field.pick(point);
    const loot = this.remains?.pick(point, picked !== -1) ?? -1;
    if (loot !== -1) return this.collect(loot);
    if (picked !== -1) {
      if (this.expedition.below) return this.dragon(picked);
      if (picked === this.encounter.battle.partner) return this.focusSupport('dummy');
      this.cast(0, picked);
      return;
    }
    // Ignore transparent sprite padding so the adjacent tiles stay clickable.
    if (
      this.encounter.supportTarget >= 0 &&
      Math.abs(point.x - this.hero.x) <= 17 &&
      point.y >= this.hero.y - 55 &&
      point.y <= this.hero.y + 3
    )
      return this.focusSupport('self');
    const x = pixelToTileX(point.x, TILE);
    const y = pixelToTileY(point.y, TILE);
    this.hud.stop();
    const accepted = this.motion.goTo(x, y);
    if (accepted) this.duo.send({ type: 'go', tile: { x, y } });
    this.rejectedUntil = accepted ? 0 : this.time.now + 380;
    this.target.clear().setPosition(x * TILE, y * TILE);
    this.target.lineStyle(2, accepted ? 0xfff2ac : 0xff7777).strokeRect(2, 2, TILE - 4, TILE - 4);
    if (!accepted) {
      this.target.lineBetween(9, 9, TILE - 9, TILE - 9);
      this.target.lineBetween(9, TILE - 9, TILE - 9, 9);
    }
  }

  private receive(frame: Frame) {
    this.frame = frame;
    const { me, peer } = frame;
    if (me.below !== this.expedition.below) this.changeFloor();
    if (me.selected !== this.hud.selected) {
      this.hud.reflect(me.selected);
      this.bags.select(me.selected);
      this.effects.clear();
    }
    const { battle } = this.encounter;
    battle.select(me.selected);
    battle.ally = peer?.below === me.below ? peer : undefined;
    battle.display(frame.battle, me.hero);
    if (this.encounter.supportTarget !== frame.recipient)
      this.encounter.focusSupport(frame.recipient);
    this.encounter.target = frame.target;
    this.motion.display(me.tile, me.facing, frame.reserved, me.progress, frame.goal);
    this.bar.notify(frame.notice);
  }

  private play(event: TrainingEvent, origin: { x: number; y: number }, other: boolean) {
    if (event.type === 'cast') {
      if (other) this.companion.cast();
      else this.pose = 290;
    }
    if (event.type === 'hit' && event.amount && event.affinity !== 'resistant')
      this.field.hit(event.target);
    if (event.type === 'counter' && event.damage) {
      if (other) this.companion.hit();
      else this.hurt = 165;
    }
    if (other && (event.type === 'heal' || event.type === 'cast') && event.target === ALLY)
      this.effects.play({ ...event, target: CASTER }, origin);
    else this.effects.play(event, origin);
  }

  public override update(time: number, delta: number): void {
    if (!this.ready || this.hud.paused) return;
    const ms = Math.min(delta, 250);
    const packet = this.duo.take();
    if (packet) this.receive(packet);
    if (!this.duo.active) this.bar.notify(this.encounter.update(ms));
    const { peer, following, auto } = this.frame ?? {};
    const ally = peer?.below === this.expedition.below ? peer : undefined;
    const focused = this.encounter.supportTarget === ALLY;
    this.panel.update(
      peer,
      this.expedition.below,
      this.hud.selected === 1,
      focused,
      !!following,
      !!auto,
      this.duo.state,
    );
    this.bar.update(ms, this.encounter.target, this.encounter.supportTarget);
    const searched = this.bags.searching;
    if (searched !== null && !this.expedition.withinReach(searched)) this.bags.leaveCorpse();
    const corpse = this.expedition.arrive();
    if (corpse !== null) this.bags.openCorpse(corpse);
    const viewing = this.bags.viewingGround;
    if (viewing && !withinReach(this.world, this.motion.tile, viewing)) this.bags.leaveGround();
    if (this.pendingGround && !this.motion.moving && !this.motion.target) {
      const { ref, inspect } = this.pendingGround;
      this.pendingGround = undefined;
      if (withinReach(this.world, this.motion.tile, ref)) {
        this.motion.face(ref.tile);
        this.bags.openGround(ref, inspect);
      } else this.bar.notify('No se pudo llegar al objeto.');
    }
    this.hud.inventory(this.bags.opened);
    const { position, facing, progress, tile, target } = this.motion;
    this.ground.showRange(tile);
    const x = tileToPixelX(position.x, TILE);
    const y = tileToPixelY(position.y, TILE);
    const origin = { x, y };
    this.pose = Math.max(0, this.pose - ms);
    this.hurt = Math.max(0, this.hurt - ms);
    const battle = this.encounter.battle;
    this.companion.update(
      ms,
      ally,
      focused,
      !!ally && Math.hypot(ally.position.x - position.x, ally.position.y - position.y) < 0.6,
    );
    const otherFeet = this.companion.feet();
    for (const event of packet?.events ?? battle.drain()) this.play(event, origin, false);
    if (ally) for (const event of packet?.other ?? []) this.play(event, otherFeet, true);
    if (this.field instanceof DragonField) {
      let swipe = false;
      for (const event of packet?.dragons ?? battle.drainDragonEvents()) {
        const other = 'victim' in event && !!ally && event.victim === ally.id;
        const victim = other ? otherFeet : origin;
        if (event.type === 'breath') this.field.breathe(event.source, event.tiles);
        if (event.type === 'damage') {
          if (event.damage) {
            if (other) this.companion.hit();
            else this.hurt = 165;
          }
          this.effects.incoming(victim, event.damage, event.absorbed, swipe, other);
        }
        swipe = event.type === 'melee';
        if (event.type === 'melee') this.field.melee(event.source, victim);
        if (event.type === 'respawn')
          this.bar.notify(event.source ? 'El Magno ha vuelto' : 'El dragón ha vuelto');
        if (event.type === 'defeat') {
          if (this.duo.active) {
            this.bar.notify('Toca el cuerpo para recoger el botín');
            continue;
          }
          this.bags.drop(event.source, event.tile);
          try {
            localStorage.setItem(
              'project-rook.respawn.' + event.source,
              String(Date.now() + battle.targets[event.source].respawnMs),
            );
          } catch {
            /* Storage is optional. */
          }

          this.bar.notify('Toca el cuerpo para recoger el botín');
        }
      }
      this.remains?.update(this.bags.corpses);
      battle.targets.forEach((enemy, i) =>
        this.hud.route(i, enemy.respawnMs, !enemy.hp && !!this.expedition.closestBody(i)),
      );
    }
    if (!this.duo.active && this.expedition.atStairs()) {
      this.changeFloor();
      return this.update(time, 0);
    }
    this.stair.update(this.reduced ? 0 : time, origin);
    this.field.update(ms, this.encounter, origin);
    this.effects.update(
      x,
      y,
      battle.hero.shield,
      ms,
      battle.targets.findIndex((t) => t.absorb > 0),
      ally ? { ...otherFeet, shield: ally.hero.shield } : undefined,
    );
    const thrust = this.reduced || this.motion.moving ? 0 : Math.sin((Math.PI * this.pose) / 290);
    const frame = frameFor(this.hud.selected, facing, thrust > 0.25 ? 0.35 : progress);
    if (frame !== this.lastFrame) {
      this.hero.setFrame(frame);
      this.lastFrame = frame;
    }
    this.hero
      .setFlipX(facing.x < 0)
      .setPosition(x + facing.x * thrust * 5, y + facing.y * thrust * 5 - (frame % 3 === 0 ? 0 : 1))
      .setRotation(facing.x * thrust * 0.14)
      .setAlpha(this.hurt > 0 ? 0.7 : 1);
    this.hero.setDepth(y + 0.1);
    this.shadow.setPosition(x, y - 1).setDepth(y - 0.5);
    this.reveal(x, y);
    this.pointer.setVisible(
      !this.stair.pick({ x, y: y - 66 }) &&
        (this.expedition.below
          ? this.field.pick({ x, y: y - 66 }) === -1
          : !practice.some(
              (p) => Math.abs(p.tile.x - position.x) < 1.5 && Math.abs(p.tile.y - position.y) < 2.5,
            )),
    );
    this.pointer.setPosition(x, y - 66 + (this.reduced ? 0 : 1.5 * Math.sin(time / 250)));
    this.grid.setVisible(this.hud.grid);
    this.target.setVisible(
      (!!target && this.target.x === target.x * TILE && this.target.y === target.y * TILE) ||
        time < this.rejectedUntil,
    );
    this.hud.update(tile);
    const camera = this.cameras.main;
    let focusX = x;
    let focusY = y - 25;
    if (this.expedition.below) {
      // Leave the dragon in shot at max bow range in portrait, and keep the
      // nameplate above the spell dock in landscape.
      if (camera.width / camera.zoom < 650) {
        for (const [i, enemy] of battle.targets.entries()) {
          const dx = (enemy.hp ? this.field.feet(i).x : tileToPixelX(enemy.tile.x, TILE)) - x;
          const weight = Phaser.Math.Clamp((340 - Math.abs(dx)) / 119, 0, 1);
          focusX += dx * weight * 0.48;
        }
      }
      if (camera.height < 560) focusY -= 45;
    }
    camera.centerOn(focusX, focusY);
    // On the world edges the camera stops. Move the HUD clear of the avatar.
    const distanceTop = (y - 55) * camera.zoom;
    const distanceBottom = (this.height - y) * camera.zoom;
    const overlay =
      distanceTop < TOP_CLEARANCE
        ? 'north'
        : distanceBottom < Math.min(BOTTOM_CLEARANCE, camera.height * 0.28)
          ? 'south'
          : '';
    if (this.lastOverlay !== overlay) {
      document.body.dataset.edge = overlay;
      this.lastOverlay = overlay;
    }
  }
}
