import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import type { Encounter } from './encounter';
import type { Tile } from './motion';
import { DragonFire } from './dragon-fire';
import { cavern, lairs } from './havenreach';

type Point = { x: number; y: number };
const TILE = cavern.map.tilewidth;
const STEP_MS = 230;
const STRIKE_MS = 320;
const ARRIVAL_MS = 640;
const ALERT_MS = 1150;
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
  const body = scene.add
    .image(x, y + 10, 'wyrms', index)
    .setDepth(y)
    .setOrigin(0.5, 1)
    .setDisplaySize(size, size)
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
    label,
    x,
    y,
    size,
    shadow,
    light,
    bar,
    sparks,
    shake: 0,
    roar: 0,
    alive: true,
    initialized: false,
    arrival: 0,
    charging: false,
    chasing: false,
    alert: 0,
    stride: { fromX: x, fromY: y, toX: x, toY: y, elapsed: STEP_MS, foot: 1 },
    strike: { x: 0, y: 0, dx: 0, dy: 0, elapsed: STRIKE_MS },
  };
}

type Figure = ReturnType<typeof figure>;

function mouth({ body, size }: Figure, i: number) {
  return {
    x: body.x + (body.flipX ? -1 : 1) * size * (i ? 0.32 : 0.345),
    y: body.y - size * (i ? 0.68 : 0.56),
  };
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
    stride.foot *= -1;
  }
  stride.elapsed = min(STEP_MS, stride.elapsed + ms);
  const t = stride.elapsed / STEP_MS;
  const progress = t * t * (3 - 2 * t);
  fig.x = stride.fromX + (x - stride.fromX) * progress;
  fig.y = stride.fromY + (y - stride.fromY) * progress;
  return t === 1 ? 0 : sin(t * PI);
}

// Draw curved, tapered talon trails at the point of contact, even if the hero
// steps away before the last embers fade.
const CLAW_LAYERS = [
  { color: 0xc52908, alpha: 0.86, width: 4 },
  { color: 0xff9013, alpha: 1, width: 2.7 },
  { color: 0xfff7b2, alpha: 1, width: 1.35 },
];
function claws({ strike, sparks, body }: Figure, reduced: boolean) {
  const t = strike.elapsed / STRIKE_MS;
  const side = body.flipX ? -1 : 1;
  const fade = min(1, (1 - t) * 2);
  const head = reduced ? 1 : min(1, t * 3.2);
  const tail = reduced ? 0 : max(0, (t - 0.36) * 1.55);
  const first = Math.ceil(tail * 24);
  const last = Math.floor(head * 24);
  for (const { color, alpha, width } of CLAW_LAYERS) {
    sparks.fillStyle(color, alpha * fade);
    for (let j = first; j <= last; j++) {
      const q = j / 24;
      const edge = sin(PI * q);
      const x = round(strike.x + side * ((q - 0.5) * 42 + edge * 8));
      const y = round(strike.y - 26 + (q - 0.5) * 55);
      const r = max(1, round(width * edge));
      for (let claw = -1; claw <= 1; claw++)
        sparks.fillRect(x + side * 10 * claw - r, y - 6 * claw - r, 2 * r, 2 * r + 1);
    }
  }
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
  private fire: DragonFire;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private reduced: boolean,
  ) {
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
    const { x, y, body } = this.figures[i];
    return { x, y, body };
  }

  hit(i: number) {
    this.figures[i].shake = 200;
  }

  breathe(i: number, tiles: readonly Tile[]) {
    const fig = this.figures[i];
    fig.roar = 480;
    this.fire.breath(mouth(fig, i), tiles);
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
    light.clear();
    sparks.clear();
    for (let k = 0; k < 5; k++) {
      light
        .fillStyle(color, 0.038 + 0.02 * charge)
        .fillEllipse(0, -size * 0.45, size * (1.43 - k * 0.18), size * (1.29 - k * 0.14));
    }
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
      const m = mouth(fig, i);
      for (let k = 4; k >= 1; k--)
        sparks
          .fillStyle(k === 1 ? 0xffff95 : 0xff5206, k === 1 ? 0.94 : 0.18)
          .fillCircle(m.x, m.y, k * (1.5 + charge * 4));
      for (let k = 0; k < 10; k++) {
        const a = k * 2.4 + t * 0.006,
          d = 35 * ((k * 0.54 + t * 0.001) % 1);
        sparks.fillStyle(0xffbc55, charge).fillRect(m.x + cos(a) * d, m.y + sin(a) * d, 3, 3);
      }
    }
    if (fig.arrival) arrival(fig, color);
    if (fig.strike.elapsed < STRIKE_MS) claws(fig, this.reduced);
  }

  private health(fig: Figure, i: number, hp: number, maxHp: number, hero: Point) {
    const { x, y, bar, label, size } = fig;
    const baseY = y - size - 4;
    const w = i ? 146 : 116;
    const behind = abs(hero.x - x) < w / 2 + 22 && abs(hero.y - 25 - baseY + 12) < 40;
    label.setVisible(!behind);
    bar.clear();
    if (behind) return;
    const title = (i ? 'Dragón magno' : 'Dragón') + '  ·  ' + hp;
    if (label.text !== title) label.setText(title);
    label.setPosition(x, baseY - 5);
    if (fig.alert) {
      // Put the sight cue on the side facing the hero so it fits on narrow screens.
      const offset = max(w, label.width) / 2 + 12;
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
    this.fire.update(ms, encounter.battle);
    const preparations = encounter.battle.breaths;
    this.figures.forEach((fig, i) => {
      const { body, shadow, label, bar, light, sparks, strike, stride, size } = fig;
      const { hp, maxHp, tile } = encounter.battle.targets[i];
      if (!hp) {
        if (fig.alive) {
          fig.alive = false;
          body.setVisible(false);
          shadow.setVisible(false);
          label.setVisible(false);
          light.clear();
          sparks.clear();
          bar.clear();
          fig.shake = fig.roar = fig.arrival = 0;
          fig.charging = fig.chasing = false;
          fig.alert = 0;
          strike.elapsed = STRIKE_MS;
        }
        return;
      }
      const entering = !fig.alive || !fig.initialized;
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
      fig.alert = chase && !fig.chasing ? ALERT_MS : max(0, fig.alert - ms);
      fig.chasing = chase;
      if (!fig.charging && !fig.roar && !attacking) {
        const dx = wind || chase ? hero.x - x : stride.toX - stride.fromX;
        if (abs(dx) > 4) body.setFlipX(dx < 0);
      }
      fig.charging = !!wind;
      const side = body.flipX ? -1 : 1;
      const idle = this.reduced ? 0 : sin(this.time / 510 + i * 1.64);
      const recoil = this.reduced ? 0 : sin(fig.shake / 33) * fig.shake * 0.043;
      const surge = this.reduced ? 0 : sin((PI * fig.roar) / 480);
      const t = strike.elapsed / STRIKE_MS;
      const lunge = attacking && !this.reduced ? sin(PI * Math.sqrt(t)) : 0;
      const behind = hero.y < y && hero.y > y - size && abs(hero.x - x) < size * 0.45;
      const fade = 1 - 0.75 * max(0, 1 - (ARRIVAL_MS - fig.arrival) / 250);
      if (body.depth !== y) {
        body.setDepth(y);
        shadow.setDepth(y - 1);
        light.setDepth(y - 0.5);
      }
      body
        .setPosition(
          x + recoil + side * surge * 5 + strike.dx * lunge * 14,
          y + 11 + idle * 2 - charge * 4 - lift * 5 + strike.dy * lunge * 10,
        )
        .setRotation(
          side * (idle * 0.011 + surge * 0.04 - charge * 0.04 + lunge * 0.083) +
            lift * stride.foot * 0.024,
        )
        .setAlpha(fade * (behind ? 0.44 : fig.shake > 120 ? 0.72 : 1));
      shadow
        .setPosition(x, y)
        .setScale(1 - lift * 0.075)
        .setAlpha(fade);
      light.setPosition(x, y);
      this.illuminate(fig, i, charge);
      this.health(fig, i, hp, maxHp, hero);
    });
  }
}
