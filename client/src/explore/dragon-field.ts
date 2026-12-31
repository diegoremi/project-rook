import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import type { Encounter } from './encounter';
import type { Tile } from './motion';
import { talonTrail } from './talon-trail';
import { jawOpen, paintDragon, RIG } from './dragon-rig';
import { paintTailAtlas, TAIL_SIZE } from './dragon-tail';
import { DragonFire } from './dragon-fire';
import { placeDragonLabel } from './dragon-label';
import { cavern, lairs } from './havenreach';

type Point = { x: number; y: number };
const TILE = cavern.map.tilewidth;
const STEP_MS = 230;
const STRIKE_MS = 480;
const ROAR_MS = 540;
const ARRIVAL_MS = 640;
const ALERT_MS = 1150;
const ALERT_OFFSET = 12;
const { sin, cos, round, min, max, abs, PI } = Math;

function figure(scene: Phaser.Scene, tile: Tile, index: number, depth: number) {
  const x = tileToPixelX(tile.x, TILE),
    y = tileToPixelY(tile.y, TILE);
  const size = index ? 192 : 155;
  const shadow = scene.add.ellipse(x, y, size * 0.92, size * 0.22, 0x040415, 0.64).setDepth(y - 1);
  const light = scene.add
    .graphics()
    .setPosition(x, y)
    .setDepth(y - 0.5);
  // Reuse the canvas on floor changes. It is the single animated sprite
  // used by the depth sorter, hit feedback and ice snapshot.
  const key = 'live-dragon-' + index;
  const surface = scene.textures.exists(key)
    ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture)
    : scene.textures.createCanvas(key, RIG.width, RIG.height)!;
  const tailKey = 'dragon-tail-' + index;
  if (!scene.textures.exists(tailKey)) {
    const sheet = scene.textures.createCanvas(tailKey, TAIL_SIZE, TAIL_SIZE)!;
    paintTailAtlas(sheet.getContext(), index === 1);
  }
  const tail = scene.textures.get(tailKey).getSourceImage() as HTMLCanvasElement;
  const body = scene.add
    .image(x, y + 11, key)
    .setDepth(y)
    .setOrigin(0.5, RIG.anchor / RIG.height)
    .setScale(size / RIG.scale)
    .setFlipX(index === 1);
  const bar = scene.add.graphics().setDepth(depth);
  const label = scene.add
    .text(x, y - size, '', {
      fontFamily: 'Georgia, serif',
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#fff4c6',
      stroke: '#0c0711',
      strokeThickness: 4,
      resolution: 2,
    })
    .setDepth(depth + 1)
    .setOrigin(0.5, 1);
  const sparks = scene.add.graphics().setDepth(depth - 1);
  return {
    body,
    surface,
    tail,
    phase: 0,
    frameMs: 0,
    open: false,
    nozzle: { x: 0, y: 0 },
    emit: null as readonly Tile[] | null,
    label,
    x,
    y,
    size,
    shadow,
    light,
    lightCharge: -1,
    bar,
    sparks,
    shake: 0,
    roar: 0,
    alive: true,
    initialized: false,
    arrival: 0,
    charging: false,
    focus: undefined as number | undefined,
    alert: 0,
    stride: { fromX: x, fromY: y, toX: x, toY: y, elapsed: STEP_MS, foot: 1 },
    strike: { x: 0, y: 0, dx: 0, dy: 0, elapsed: STRIKE_MS },
  };
}

type Figure = ReturnType<typeof figure>;

function mouth({ body, nozzle }: Figure) {
  const dx = nozzle.x * body.scaleX * (body.flipX ? -1 : 1),
    dy = nozzle.y * body.scaleY;
  const c = cos(body.rotation),
    s = sin(body.rotation);
  return { x: body.x + dx * c - dy * s, y: body.y + dx * s + dy * c };
}

// Follow the authoritative tile without shifting a hitbox or camera during a lunge.
// Re-entering the floor or respawning must never tween across an entire chamber.
function walk(fig: Figure, tile: Tile, ms: number, snap: boolean) {
  const { stride } = fig;
  const x = tileToPixelX(tile.x, TILE);
  const y = tileToPixelY(tile.y, TILE);
  if (snap || x !== stride.toX || y !== stride.toY) {
    stride.fromX = fig.x;
    stride.fromY = fig.y;
    stride.toX = x;
    stride.toY = y;
    stride.elapsed = snap ? STEP_MS : 0;
    if (!snap) stride.foot *= -1;
  }
  stride.elapsed = min(STEP_MS, stride.elapsed + ms);
  const t = stride.elapsed / STEP_MS;
  const progress = t * t * (3 - 2 * t);
  fig.x = stride.fromX + (x - stride.fromX) * progress;
  fig.y = stride.fromY + (y - stride.fromY) * progress;
  return t === 1 ? 0 : sin(t * PI);
}

function arrival({ light, sparks, size, arrival, x, y }: Figure, color: number) {
  const t = 1 - arrival / ARRIVAL_MS;
  const width = size * (0.45 + t);
  light
    .lineStyle(3, color, 0.9 * (1 - t))
    .strokeEllipse(0, 0, width, width * 0.26)
    .lineStyle(1, 0xffefab, 1 - t)
    .strokeEllipse(0, 0, width * 0.86, width * 0.23);
  for (let i = 0; i < 14; i++) {
    const a = (i * 2 * PI) / 14;
    const h = sin(t * PI) * size * (0.19 + 0.14 * cos(5 * a));
    const px = round(x + cos(a) * width * 0.44);
    const py = round(y + sin(a) * width * 0.11);
    sparks
      .fillStyle(color, 0.65 * (1 - t))
      .fillRect(px - 2, py - h, 4, h)
      .fillStyle(0xffeb98, 1 - t)
      .fillRect(px - 1, py - h - 2, 2, 4);
  }
}

export class DragonField {
  private figures: Figure[];
  private readonly atlas: Parameters<CanvasRenderingContext2D['drawImage']>[0];
  private fire: DragonFire;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private reduced: boolean,
  ) {
    this.atlas = scene.textures.get('dragon-parts').getSourceImage() as typeof this.atlas;
    this.figures = lairs.map((tile, i) => figure(scene, tile, i, depth));
    this.fire = new DragonFire(scene, depth - 2, reduced);
  }

  pick(p: Point) {
    return this.figures.findIndex(
      ({ body, label, alive, size }) =>
        alive &&
        ((label.visible && label.getBounds().contains(p.x, p.y)) ||
          (abs(p.x - body.x) < size * 0.47 && p.y < body.y + 5 && p.y > body.y - size * 0.97)),
    );
  }

  feet(i: number) {
    const { x, y, body, size } = this.figures[i];
    return { x, y, body, size };
  }

  hit(i: number) {
    this.figures[i].shake = 200;
  }

  breathe(i: number, tiles: readonly Tile[]) {
    const fig = this.figures[i];
    fig.roar = ROAR_MS;
    fig.emit = tiles;
  }

  melee(i: number, hero: Point) {
    const fig = this.figures[i];
    const dx = hero.x - fig.x;
    const dy = hero.y - fig.y;
    const distance = max(1, Math.hypot(dx, dy));
    fig.strike = { ...hero, dx: dx / distance, dy: dy / distance, elapsed: 0 };
    if (abs(dx) > 4) fig.body.setFlipX(dx < 0);
  }

  private illuminate(fig: Figure, i: number, charge: number) {
    const { sparks, light, size, x, y } = fig;
    const color = i ? 0xff520d : 0x36efac;
    const t = this.time;
    // Keep the glow geometry while the dragon moves. Arrival rings share this layer.
    if (fig.lightCharge !== charge || fig.arrival) {
      light.clear().fillStyle(color, 0.038 + 0.02 * charge);
      for (let k = 0; k < 5; k++)
        light.fillEllipse(0, -size * 0.45, size * (1.43 - k * 0.18), size * (1.29 - k * 0.14));
      fig.lightCharge = fig.arrival ? -1 : charge;
    }
    sparks.clear();
    for (let k = 0; k < 27; k++) {
      const u = (k * 0.387 + t * (0.00019 + 0.00007 * (k % 4))) % 1;
      const px = x + size * (0.48 * cos(k * 3.3) + 0.06 * sin(u * 8 + k));
      const py = y - size * u;
      const s = k % 3 === 0 ? 3 : 2;
      sparks
        .fillStyle(k % 5 ? color : 0xfff7a2, sin(u * PI) * 0.88)
        .fillRect(round(px), round(py), s, s);
    }
    if (charge > 0) {
      const m = mouth(fig);
      for (let k = 4; k >= 1; k--)
        sparks
          .fillStyle(k === 1 ? 0xffff95 : 0xff5206, k === 1 ? 0.94 : 0.18)
          .fillCircle(m.x, m.y, k * (0.75 + charge * 1.5));
      for (let k = 0; k < 10; k++) {
        const a = k * 2.4 + t * 0.006,
          d = 35 * ((k * 0.54 + t * 0.001) % 1);
        sparks.fillStyle(0xffbc55, charge).fillRect(m.x + cos(a) * d, m.y + sin(a) * d, 3, 3);
      }
    }
    if (fig.arrival) arrival(fig, color);
    if (fig.strike.elapsed < STRIKE_MS)
      talonTrail(
        sparks,
        fig.strike.x,
        fig.strike.y,
        fig.body.flipX ? -1 : 1,
        fig.strike.elapsed / STRIKE_MS,
        i === 1,
        this.reduced,
      );
  }

  drawHealth(encounter: Encounter, hero: Point, controls: readonly DOMRect[]) {
    this.figures.forEach((fig, i) => {
      if (!fig.alive) return;
      const { hp, maxHp } = encounter.battle.targets[i];
      this.health(fig, i, hp, maxHp, hero, controls);
    });
  }

  private health(
    fig: Figure,
    i: number,
    hp: number,
    maxHp: number,
    hero: Point,
    controls: readonly DOMRect[],
  ) {
    const { bar, label } = fig;
    const w = i ? 146 : 116;
    const title = (i ? 'Dragón magno' : 'Dragón') + '  ·  ' + hp;
    if (label.text !== title) label.setText(title);
    // The alert can switch sides and rises up to 35 units above the bar.
    const alertRoom = fig.alert ? ALERT_OFFSET + 5 : 0;
    const anchor = placeDragonLabel(
      label.scene.cameras.main,
      controls,
      fig,
      max(w + 6, label.width) + 2 * alertRoom,
      max(label.height + 5, fig.alert ? 35 : 0),
    );
    bar.clear();
    if (!anchor || (abs(hero.x - anchor.x) < w / 2 + 22 && abs(hero.y - 25 - anchor.y + 12) < 40)) {
      label.setVisible(false);
      return;
    }
    const { x, y: baseY } = anchor;
    label.setVisible(true);
    label.setPosition(x, baseY - 5);
    if (fig.alert) {
      // Put the sight cue on the side facing the hero so it fits on narrow screens.
      const offset = max(w, label.width) / 2 + ALERT_OFFSET;
      const cx = round(x + (hero.x < x ? -offset : offset));
      const lift = this.reduced ? 0 : 6 * sin(PI * min(1, (ALERT_MS - fig.alert) / 270));
      const top = round(baseY - 27 - lift);
      const a = min(1, fig.alert / 240);
      bar
        .fillStyle(0x351008, a)
        .fillRect(cx - 5, top - 2, 10, 16)
        .fillRect(cx - 5, top + 14, 10, 9)
        .fillStyle(0xff930e, a)
        .fillRect(cx - 3, top, 6, 12)
        .fillRect(cx - 3, top + 15, 6, 6)
        .fillStyle(0xffed81, a)
        .fillRect(cx - 2, top, 4, 9)
        .fillRect(cx - 2, top + 15, 4, 3);
    }
    bar.fillStyle(0x0c0912).fillRect(x - w / 2 - 3, baseY - 4, w + 6, 12);
    bar.fillStyle(i ? 0xffb552 : 0x7ae4aa).fillRect(x - w / 2 - 1, baseY - 2, w + 2, 8);
    bar.fillStyle(0x391021).fillRect(x - w / 2, baseY - 1, w, 6);
    const fill = Math.ceil((w * hp) / maxHp);
    bar.fillStyle(0xc41a23).fillRect(x - w / 2, baseY - 1, fill, 6);
    bar.fillStyle(0xff6553).fillRect(x - w / 2, baseY - 1, fill, 3);
  }

  update(ms: number, encounter: Encounter, hero: Point) {
    if (!this.reduced) this.time += ms;
    const preparations = encounter.battle.breaths;
    this.figures.forEach((fig, i) => {
      const { body, shadow, label, bar, light, sparks, strike, stride, size } = fig;
      const { hp, tile } = encounter.battle.targets[i];
      if (!hp) {
        if (fig.alive) {
          fig.alive = false;
          body.setVisible(false);
          shadow.setVisible(false);
          label.setVisible(false);
          light.clear();
          fig.lightCharge = -1;
          sparks.clear();
          bar.clear();
          fig.shake = fig.roar = fig.arrival = 0;
          fig.charging = false;
          fig.focus = undefined;
          fig.alert = 0;
          fig.emit = null;
          strike.elapsed = STRIKE_MS;
        }
        return;
      }
      const entering = !fig.alive || !fig.initialized;
      const frozen = encounter.battle.dragonFrozen(i);
      const lift = walk(fig, tile, ms, entering || this.reduced);
      const { x, y } = fig;
      if (!fig.alive) {
        fig.arrival = this.reduced ? 0 : ARRIVAL_MS;
        fig.alive = true;
        body.setVisible(true).setFlipX(i === 1);
        shadow.setVisible(true);
      }
      fig.initialized = true;
      const wind = preparations.find((b) => b.source === i);
      const charge = wind ? 1 - wind.remaining / wind.duration : 0;
      fig.shake = max(0, fig.shake - ms);
      fig.roar = max(0, fig.roar - ms);
      fig.arrival = max(0, fig.arrival - ms);
      strike.elapsed = min(STRIKE_MS, strike.elapsed + ms);
      const attacking = strike.elapsed < STRIKE_MS;
      const chase = encounter.battle.dragonMode(i) === 'chase';
      const focus = encounter.battle.dragonFocus(i);
      fig.alert = focus === undefined ? 0 : focus !== fig.focus ? ALERT_MS : max(0, fig.alert - ms);
      fig.focus = focus;
      if (!frozen && !fig.charging && !fig.roar && !attacking) {
        // The dragon must face the same victim from either player's camera.
        const aim = encounter.battle.dragonAim(i);
        const dx =
          wind || chase
            ? (aim ? tileToPixelX(aim.x, TILE) : hero.x) - x
            : stride.toX - stride.fromX;
        if (abs(dx) > 4) body.setFlipX(dx < 0);
      }
      fig.charging = !!wind;
      const side = body.flipX ? -1 : 1;

      const recoil = this.reduced ? 0 : sin(fig.shake / 33) * fig.shake * 0.043;
      const surge = this.reduced ? 0 : sin((PI * fig.roar) / ROAR_MS);
      const t = strike.elapsed / STRIKE_MS;
      const lunge = attacking && !this.reduced ? sin(PI * Math.sqrt(t)) : 0;
      // The previous paint is also the exact pose captured by the frost effect.
      if (!frozen || entering) {
        if (!this.reduced) fig.phase += ms;
        fig.frameMs += ms;
        const breath = 1 - fig.roar / ROAR_MS;
        const open = jawOpen(charge, breath);
        const moving = !this.reduced && (fig.emit || attacking || fig.frameMs >= 1000 / 30);
        if (entering || moving || open !== fig.open) {
          fig.open = open;
          fig.nozzle = paintDragon(fig.surface.getContext(), this.atlas, fig.tail, i === 1, {
            time: fig.phase,
            step: stride.elapsed / STEP_MS,
            foot: stride.foot,
            charge,
            breath,
            strike: t,
            reduced: this.reduced,
          });
          fig.frameMs %= 1000 / 30;
        }
      }
      const obscured = (px: number, py: number) =>
        py < y && py > y - size && abs(px - x) < size * 0.45;
      const ally = encounter.battle.ally;
      const behind =
        obscured(hero.x, hero.y) ||
        (ally && obscured(tileToPixelX(ally.tile.x, TILE), tileToPixelY(ally.tile.y, TILE)));
      const fade = 1 - 0.75 * max(0, 1 - (ARRIVAL_MS - fig.arrival) / 250);
      if (body.depth !== y) {
        body.setDepth(y);
        shadow.setDepth(y - 1);
        light.setDepth(y - 0.5);
      }
      body
        .setPosition(
          x + recoil + side * surge * 5 + strike.dx * lunge * 14,
          y + 11 + strike.dy * lunge * 8,
        )
        .setRotation(side * (surge * 0.018 + lunge * 0.075))
        .setAlpha(fade * (behind ? 0.44 : fig.shake > 120 ? 0.72 : 1));
      shadow
        .setPosition(x, y)
        .setScale(1 - lift * 0.075)
        .setAlpha(fade);
      light.setPosition(x, y);
      if (fig.emit) {
        this.fire.breath(() => mouth(fig), fig.emit);
        fig.emit = null;
      }
      this.illuminate(fig, i, frozen ? 0 : charge);
    });
    this.fire.update(ms, encounter.battle);
  }
}
