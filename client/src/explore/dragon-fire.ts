import type Phaser from 'phaser';
import type { Tile } from './motion';
import type { Training } from './training';

type Ink = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
const { sin, cos, round, min, max } = Math;
const cell = (n: number) => n * 32 + 16;
const snap = (n: number) => round(n / 2) * 2;
const red = 0xe52d12;
const orange = 0xff7515;
const gold = 0xffcc32;
const white = 0xfffeed;

function spark(g: Ink, x: number, y: number, a: number, hot: boolean) {
  x = snap(x);
  y = snap(y);
  g.fillStyle(orange, 0.34 * a).fillRect(x - 2, y - 2, 6, 6);
  g.fillStyle(hot ? white : gold, a).fillRect(x, y, 2, hot ? 4 : 2);
}

/** Outline the union of the unsafe cells, with a faint grid inside the perimeter. */
function warning(g: Ink, tiles: readonly Tile[], charge: number, phase: number) {
  const occupied = new Set(tiles.map(({ x, y }) => `${x},${y}`));
  const safe = (x: number, y: number) => !occupied.has(`${x},${y}`);
  const pulse = 0.5 + 0.5 * sin(phase);
  tiles.forEach((tile, i) => {
    const x = tile.x * 32;
    const y = tile.y * 32;
    const wave = max(0, cos(phase - (i * 5) / tiles.length)) ** 4;
    g.fillStyle(0xb91913, 0.24 + 0.28 * charge).fillRect(x, y, 32, 32);
    g.fillStyle(orange, 0.08 + 0.2 * wave).fillRect(x + 1, y + 1, 30, 30);
    g.fillStyle(charge > 0.8 ? 0xffdd62 : 0xff7031, 0.8 + 0.2 * pulse);
    if (safe(tile.x - 1, tile.y)) g.fillRect(x, y, 2, 32);
    if (safe(tile.x + 1, tile.y)) g.fillRect(x + 30, y, 2, 32);
    if (safe(tile.x, tile.y - 1)) g.fillRect(x, y, 32, 2);
    if (safe(tile.x, tile.y + 1)) g.fillRect(x, y + 30, 32, 2);
    const r = 1 + round(2 * wave + charge);
    g.fillStyle(gold, 0.36 + 0.48 * charge).fillRect(x + 16 - r, y + 16 - r, 2 * r, 2 * r);
  });
}

/** Rising curls with staggered phases. The bright core stays low over the embers. */
function flame(g: Ink, x: number, y: number, phase: number, strength: number) {
  const a = min(1, strength);
  g.fillStyle(0x9b1408, 0.37 * a).fillRect(x - 16, y - 16, 32, 32);
  g.fillStyle(0xff4708, 0.17 * a).fillCircle(x, y, 20);
  g.fillStyle(red, 0.65 * a).fillEllipse(x, y + 6, 31, 15);
  const offset = snap(4 * cos(x * 0.23 + y * 0.41));
  for (const i of [-1, 1, 0]) {
    const p = phase + i * 2.2;
    const base = y + 6 + offset + snap(3 * cos(p * 0.67));
    const cx = x + 9 * i + snap(2 * sin(p));
    const h = max(3, round(((26 - 8 * Math.abs(i) + 7 * sin(1.1 * p)) * strength) / 3));
    for (let j = 0; j < h; j++) {
      const u = j / h;
      const bend = snap((2 + 4 * u) * sin(6 * u - p) + 2 * u * cos(2 * p));
      const r = max(1, round((1 - u) * 6 + 1.5 * sin(6 * u)));
      const px = cx + bend;
      const py = base - j * 3;
      g.fillStyle(u > 0.77 ? red : 0xff4908, a).fillRect(px - r - 1, py, 2 * r + 2, 3);
      if (u < 0.78)
        g.fillStyle(u < 0.42 ? 0xffae11 : orange, a).fillRect(px - r + 1, py, 2 * r - 2, 3);
      if (u < 0.45) g.fillStyle(u < 0.21 ? white : 0xffed67, 0.94 * a).fillRect(px - 2, py, 4, 3);
    }
  }
}

const PIXEL = 3;
const colors = [0, 0xff4407, 0xd62312, 0xff4b0c, 0xff8d12, 0xffcf32, 0xffed82, white];
const opacity = [0, 0.24, 0.77, 0.94, 0.98, 1, 1, 1];

/** A small heat field merges overlapping particles into a continuous pixel-art plume. */
class Jet {
  elapsed = 0;
  private readonly stops;
  private readonly origin: Point;
  private readonly axis: Point;
  private readonly left: number;
  private readonly top: number;
  private readonly width: number;
  private readonly heat: Uint8Array;

  constructor(
    private readonly nozzle: () => Point,
    tiles: readonly Tile[],
  ) {
    const mouth = nozzle();
    this.origin = mouth;
    const xs = [mouth.x, ...tiles.map((t) => cell(t.x))];
    const ys = [mouth.y, ...tiles.map((t) => cell(t.y))];
    this.left = round(min(...xs)) - 48;
    this.top = round(min(...ys)) - 64;
    this.width = Math.ceil((max(...xs) + 48 - this.left) / PIXEL);
    this.heat = new Uint8Array(this.width * Math.ceil((max(...ys) + 48 - this.top) / PIXEL));
    this.stops = tiles.map((t) => {
      const x = cell(t.x);
      const y = cell(t.y);
      const dx = x - mouth.x;
      const dy = y - mouth.y;
      return { x, y, dx, dy, travel: 48 + Math.hypot(dx, dy) * 0.54, seed: t.x * 7.4 + t.y * 5.7 };
    });
    // The simulation orders cells along the direction of the breath.
    const rim = this.stops.slice(-Math.ceil(this.stops.length / 3));
    this.axis = {
      x: rim.reduce((sum, p) => sum + p.dx, 0) / rim.length,
      y: rim.reduce((sum, p) => sum + p.dy, 0) / rim.length,
    };
  }

  private puff(x: number, y: number, size: number, peak: number) {
    const cx = round((x - this.left) / PIXEL);
    const cy = round((y - this.top) / PIXEL);
    const r = round(size / PIXEL);
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        const value = min(7, round(peak * (1 - (i * i + j * j) / (r * r))));
        const index = (cy + j) * this.width + cx + i;
        if (value > this.heat[index]) this.heat[index] = value;
      }
    }
  }

  private paint(g: Ink) {
    // Combine adjacent pixels of the same hue into one canvas command.
    for (let row = 0; row < this.heat.length; row += this.width) {
      for (let x = 0; x < this.width; ) {
        const value = this.heat[row + x];
        const start = x++;
        while (x < this.width && this.heat[row + x] === value) x++;
        if (value)
          g.fillStyle(colors[value], opacity[value]).fillRect(
            this.left + start * PIXEL,
            this.top + (row / this.width) * PIXEL,
            (x - start) * PIXEL,
            PIXEL,
          );
      }
    }
  }

  draw(g: Ink, sparks: Ink, reduced: boolean) {
    const ms = reduced ? 175 : this.elapsed;
    const at = this.nozzle();
    // Keep the jet attached while the neck lunges. The far end always
    // lands on the original telegraphed tiles, even as the head moves.
    const attached = max(0, min(1, (370 - ms) / 80));
    const sx = (at.x - this.origin.x) * attached;
    const sy = (at.y - this.origin.y) * attached;
    const x = this.origin.x + sx;
    const y = this.origin.y + sy;
    this.heat.fill(0);
    // Keep a white-hot stream connected to the muzzle while the wider plume rolls out.
    const tail = max(0, (ms - 230) / 145);
    const front = min(1, ms / 165);
    for (let t = tail; t < front; t += 0.024) {
      const wave = 15 * t - ms / 26;
      const px = x + (this.axis.x - sx) * t + 7 * t * cos(wave);
      const py = y + (this.axis.y - sy) * t - 44 * t * (1 - t) + 8 * t * sin(wave);
      this.puff(px, py, 10 + t * (14 + 6 * cos(wave)), 9 - 4 * t);
      // The first part of the flame passes in front of the far wing.
      if (t < 0.45) {
        const a = min(1, (0.45 - t) * 6);
        const r = round(4 + t * 11 + sin(wave));
        sparks.fillStyle(orange, 0.84 * a).fillCircle(px, py, r + 2);
        sparks.fillStyle(gold, a).fillCircle(px, py, r);
        sparks.fillStyle(white, a).fillCircle(px, py, r * 0.52);
      }
    }
    for (const stop of this.stops) {
      const { dx, dy, travel, seed } = stop;
      // Successive pressure waves curl away from the mouth, landing on the warned cells.
      for (let wave = 0; wave < 4; wave++) {
        const p = seed + 4.3 * wave;
        const t = (ms - wave * 64 - 16 * (1 + sin(p))) / travel;
        if (t < 0 || t > 1) continue;
        const arc = 4 * t * (1 - t);
        const px = x + (dx - sx) * t + arc * 11 * sin(p + 7 * t);
        const py = y + (dy - sy) * t - arc * (13 + 9 * cos(p + 5 * t));
        this.puff(px, py, 11 + t * (11 + 5 * sin(p)), 7 - t * (1.7 + 1.2 * cos(p)));
        if (!reduced && wave % 2 === 0) spark(sparks, px + sin(p) * 18, py - 17, 0.86, wave === 0);
      }
      const impact = (ms - travel) / 440;
      if (impact < 0 || impact >= 1) continue;
      const a = 1 - impact;
      flame(g, stop.x, stop.y, seed + 8 * impact, 1.4 * a);
      this.puff(stop.x + 7 * sin(seed), stop.y - 19 * impact, 10 + 15 * a, 5 * a);
      if (!reduced) {
        const drift = 29 * impact * sin(seed);
        const rise = impact * (62 + 21 * cos(seed)) - 32 * impact * impact;
        spark(sparks, stop.x + drift, stop.y - rise, a, impact < 0.5);
      }
    }
    this.paint(g);
    const flash = min(1, max(0, (320 - ms) / 120));
    if (flash > 0) {
      const r = round((7 + 2 * sin(ms / 30)) * flash);
      sparks.fillStyle(orange, 0.26 * flash).fillCircle(x, y, r + 7);
      sparks.fillStyle(gold, 0.8 * flash).fillRect(x - 7, y - 7, 14, 14);
      sparks
        .fillStyle(white, flash)
        .fillRect(x - 2, y - r, 4, 2 * r)
        .fillRect(x - r, y - 2, 2 * r, 4);
    }
  }
}

export class DragonFire {
  private readonly ground: Ink;
  private readonly sparks: Ink;
  private readonly jets: Jet[] = [];
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private readonly reduced: boolean,
  ) {
    // Ground fires stay behind actors. The jet core and embers cross their silhouettes.
    this.ground = scene.add.graphics().setDepth(0);
    this.sparks = scene.add.graphics().setDepth(depth);
  }

  breath(nozzle: () => Point, tiles: readonly Tile[]): void {
    if (tiles.length) this.jets.push(new Jet(nozzle, tiles));
  }

  update(ms: number, battle: Training): void {
    this.ground.clear();
    this.sparks.clear();
    if (!this.reduced) this.time += ms;
    for (const breath of battle.breaths) {
      const progress = 1 - breath.remaining / breath.duration;
      warning(this.ground, breath.tiles, progress, this.time / 86);
    }
    const jet = this.jets.at(-1);
    const ignition = !jet || this.reduced ? 1 : 0.3 + (jet.elapsed + ms) / 280;
    for (const { tile, remaining } of battle.fires) {
      const x = cell(tile.x);
      const y = cell(tile.y);
      const phase = Math.floor(this.time / 72) * 0.7 + tile.x * 7.4 + tile.y * 5.7;
      const strength = min(1, 0.28 + remaining / 500, ignition);
      flame(this.ground, x, y, phase, strength);
      if (!this.reduced) {
        const t = (this.time / 620 + tile.x * 0.63 + tile.y * 0.28) % 1;
        spark(this.sparks, x + 10 * sin(t * 5 + tile.y), y - 8 - 30 * t, (1 - t) * strength, false);
      }
    }
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const jet = this.jets[i];
      jet.elapsed += ms;
      if (jet.elapsed >= (this.reduced ? 260 : 740)) this.jets.splice(i, 1);
      else jet.draw(this.ground, this.sparks, this.reduced);
    }
  }
}
