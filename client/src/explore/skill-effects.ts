import type Phaser from 'phaser';
import { FREEZE_MS, type SkillId, type TrainingEvent } from './training';

type Point = { x: number; y: number };
type Ink = Phaser.GameObjects.Graphics;
type Shield = 'ward' | 'mana' | null;
type Tint = readonly [edge: number, light: number];
type Effect = {
  elapsed: number;
  duration: number;
  draw: (progress: number) => void;
  dispose?: () => void;
};

const gold: Tint = [0xf58423, 0xffeb71];
const green: Tint = [0x079c62, 0x86ff9f];
const crimson: Tint = [0x9e1343, 0xff6e57];
const palette: Record<SkillId, Tint> = {
  slash: [0xea5c26, 0xffdf8a],
  whirl: [0xf2392d, 0xffb040],
  mend: green,
  heal: green,
  light: gold,
  ward: gold,
  mana: [0x7441ff, 0x68dfff],
  ice: [0x1765dd, 0x65f4ff],
  arcane: [0x7221e7, 0xf389ff],
  fire: [0xf3330e, 0xffb222],
  arrow: [0x157e58, 0xc0ff94],
  rain: [0x157b85, 0x90ffdb],
};
const white = 0xfffceb;
const tau = Math.PI * 2;
const { sin, cos, round } = Math;

function pixel(g: Ink, x: number, y: number, size: number, color: number, alpha = 1) {
  const w = Math.max(1, round(size));
  g.fillStyle(color, alpha).fillRect(round(x - w / 2), round(y - w / 2), w, w);
}

function star(g: Ink, x: number, y: number, r: number, [edge, light]: Tint, a = 1) {
  x = round(x);
  y = round(y);
  r = round(r);
  g.fillStyle(edge, 0.32 * a).fillCircle(x, y, r + 2);
  g.fillStyle(light, a)
    .fillRect(x - 1, y - r, 2, r * 2)
    .fillRect(x - r, y - 1, r * 2, 2);
  pixel(g, x, y, 4, white, a);
}

/** Draw a projectile from tip to fletching in its instantaneous direction of flight. */
function arrow(g: Ink, x: number, y: number, angle: number, tint: Tint) {
  g.save().translateCanvas(round(x), round(y)).rotateCanvas(angle);
  g.fillStyle(0x30202a).fillRect(-24, -2, 21, 4).fillTriangle(1, 0, -9, -5, -9, 5);
  g.fillStyle(0xffcc71).fillRect(-21, -1, 15, 2);
  g.fillStyle(tint[1]).fillRect(-25, -4, 5, 3).fillRect(-25, 1, 5, 3);
  g.fillStyle(white).fillTriangle(0, 0, -8, -3, -8, 3);
  g.restore();
}

function missile(g: Ink, from: Point, to: Point, id: SkillId, t: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const arc = Math.min(42, Math.hypot(dx, dy) * 0.21);
  const tint = palette[id];
  // Sample the same parabola backwards for a continuous tail, even on slow frames.
  for (let i = 9; i >= 0; i--) {
    const u = t - i * 0.035;
    if (u < 0) continue;
    const x = from.x + u * dx;
    const y = from.y + u * dy - 4 * arc * u * (1 - u);
    const radius = (10 - i) * (id === 'arrow' ? 0.4 : 0.9);
    g.fillStyle(tint[0], 0.24).fillCircle(x, y, radius * 1.6);
    pixel(g, x, y, radius, tint[1], 1 - i * 0.09);
    if (i > 0) {
      if (i % 2) pixel(g, x + 5 * sin(i * 8), y - i, 3, tint[1]);
    } else if (id === 'arrow') {
      arrow(g, x, y, Math.atan2(dy - 4 * arc * (1 - 2 * u), dx), tint);
    } else {
      star(g, x, y, 9, tint);
      if (id === 'arcane') {
        for (const sign of [-1, 1]) {
          star(g, x + sign * 13 * cos(t * 10), y + sign * 10 * sin(t * 10), 4, tint);
        }
      }
    }
  }
}

function area(g: Ink, { x, y }: Point, t: number, rain: boolean) {
  const tint = rain ? palette.rain : palette.whirl;
  for (let i = 0; i < 9; i++) {
    const cx = x + ((i % 3) - 1) * 32;
    const cy = y + (Math.floor(i / 3) - 1) * 32;
    g.fillStyle(tint[0], 0.18).fillRect(cx - 15, cy - 15, 30, 30);
    g.lineStyle(1, tint[1], 0.72).strokeRect(cx - 15, cy - 15, 30, 30);
    if (!rain) continue;
    const u = Math.max(0, (t - 0.14) / 0.86);
    const height = (1 - u * u) * (100 + ((i * 29) % 56));
    const px = cx + height * 0.28;
    const py = cy - height - 6;
    g.lineStyle(3, tint[1], 0.66).lineBetween(px, py, px + 11, py - 39);
    arrow(g, px, py, Math.atan2(1, -0.28), tint);
  }
}

function swing(g: Ink, { x, y }: Point, to: Point, t: number, whirl: boolean) {
  const tint = whirl ? palette.whirl : palette.slash;
  const reach = whirl ? 46 : Math.max(34, Math.hypot(to.x - x, to.y - y));
  const facing = Math.atan2(to.y - y, to.x - x);
  const end = whirl ? -Math.PI / 2 + tau * t : facing - 1.5 * (1 - t * t);
  // A tapered crescent follows the leading blade. The tip reaches the target on impact.
  for (let i = 0; i <= 32; i++) {
    const u = i / 32;
    const a = end - (1 - u) * (whirl ? 3.6 : 1.3);
    const px = x + reach * cos(a);
    const py = y + reach * sin(a);
    pixel(g, px, py, 14 * u, tint[0], u * 0.6);
    pixel(g, px, py, 8 * u, tint[1], u);
    pixel(g, px + 2 * cos(a), py + 2 * sin(a), 3, white, u);
  }
  g.save().translateCanvas(round(x), round(y)).rotateCanvas(end);
  g.fillStyle(0x321d30).fillRect(9, -2, 10, 4).fillRect(16, -7, 4, 14);
  g.fillStyle(0xffba39).fillRect(17, -6, 2, 12);
  g.fillStyle(0x8eb9ea).fillTriangle(19, -4, 19, 4, reach + 3, 0);
  g.fillStyle(white).fillTriangle(19, -4, 19, 0, reach + 3, 0);
  g.restore();
  star(g, x + reach * cos(end), y + reach * sin(end), 6, tint);
}

function burst(g: Ink, { x, y }: Point, tint: Tint, t: number, ice = false) {
  const a = 1 - t;
  const radius = 5 + 23 * (1 - a * a);
  g.fillStyle(tint[0], 0.26 * a).fillCircle(x, y, radius);
  g.lineStyle(2, tint[1], a * a).strokeCircle(x, y, radius);
  star(g, x, y, 14 * a, tint, a);
  for (let i = 0; i < 12; i++) {
    const angle = (tau * i) / 12;
    const r = radius * (0.85 + (i % 3) * 0.21);
    const px = x + cos(angle) * r;
    const py = y + sin(angle) * r;
    if (ice && i % 2 === 0) {
      g.lineStyle(2, tint[1], a).lineBetween(x, y, px, py);
      star(g, px, py, 5, tint, a);
    } else {
      pixel(g, px, py + 9 * t * t, 2 + 4 * a, i % 2 ? white : tint[1], a);
    }
  }
}

function restore(g: Ink, { x, y }: Point, t: number, tint: Tint) {
  const a = Math.min(1, 2 * (1 - t));
  g.lineStyle(2, tint[1], a).strokeEllipse(x, y, 34 + 23 * t, 12 + 12 * t);
  for (let i = 0; i < 8; i++) {
    const px = x + (i % 2 ? 1 : -1) * (12 + ((7 * i) % 16));
    const py = y - ((i * 19) % 30) - 38 * t;
    star(g, px, py, i % 3 === 0 ? 7 : 4, tint, a);
  }
}

function frost(g: Ink, { x, y }: Point, strength: number) {
  g.fillStyle(palette.ice[0], strength * 0.35).fillEllipse(x, y - 3, 50, 13);
  for (let i = -3; i <= 3; i++) {
    const base = x + i * 6;
    const tip = base + i * 1.6;
    const top = y - (i % 2 ? 21 : 13);
    g.fillStyle(palette.ice[0], strength * 0.83).fillTriangle(base - 5, y, base + 5, y, tip, top);
    g.fillStyle(palette.ice[1], strength).fillTriangle(base - 4, y - 1, base, y - 4, tip, top);
    pixel(g, tip, top + 1, 2, white, strength);
  }
}

function bubble(g: Ink, x: number, y: number, shield: NonNullable<Shield>, phase: number) {
  const tint = palette[shield];
  const r = 32 + sin(phase * 2);
  g.fillStyle(tint[0], 0.12).fillCircle(x, y, r);
  g.lineStyle(5, tint[0], 0.44).strokeCircle(x, y, r);
  g.lineStyle(2, tint[1], 0.94).strokeCircle(x, y, r);
  for (let i = 0; i < 4; i++) {
    const a = phase + (i * tau) / 4;
    star(g, x + cos(a) * r, y + sin(a) * r, i % 2 ? 4 : 6, tint);
  }
  for (let i = 0; i < 6; i++) {
    const a = 3.66 + i * 0.09;
    pixel(g, x + cos(a) * (r - 5), y + sin(a) * (r - 5), i < 4 ? 4 : 2, white, 0.87);
  }
}

/** World-space VFX share the training clock, including pauses and reduced motion. */
export class SkillEffects {
  private readonly aura: Ink;
  private readonly ink: Ink;
  private readonly effects: Effect[] = [];
  private phase = 0;
  private shield: Shield = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly reduced: boolean,
    private readonly depth: number,
  ) {
    this.aura = scene.add.graphics().setDepth(depth);
    this.ink = scene.add.graphics().setDepth(depth + 1);
  }

  public incoming({ x, y }: Point, damage: number, absorbed: number) {
    const hero = { x, y: y - 25 };
    const tint = absorbed ? palette[this.shield ?? 'mana'] : crimson;
    this.animate(350, (t) => burst(this.ink, hero, tint, this.reduced ? 0.55 : t));
    if (absorbed) this.label(x, y - 73, String(absorbed), '#8afaff');
    if (damage) this.label(x, y - (absorbed ? 92 : 73), '−' + damage, '#ff907c');
  }

  public play(event: TrainingEvent, origin: Point, target: Point): void {
    const g = this.ink;
    const hero = { x: origin.x, y: origin.y - 25 };
    const enemy = {
      x: target.x,
      y: target.y - ('target' in event && event.target === 0 ? 26 : 16),
    };
    switch (event.type) {
      case 'cast': {
        const { id, delay } = event;
        // Instant heals emit their own event in the very same tick.
        if (id === 'heal' || id === 'mend') break;
        const tint = palette[id];
        const duration = id === 'whirl' ? 370 : id === 'slash' ? 205 : delay || 180;
        this.animate(duration, (progress) => {
          const t = this.reduced ? 0.72 : progress;
          if (id === 'slash' || id === 'whirl') {
            if (id === 'whirl') area(g, origin, t, false);
            swing(g, hero, enemy, t, id === 'whirl');
          } else if (id === 'rain') {
            area(g, target, t, true);
          } else if (id === 'light') {
            const { x, y } = enemy;
            g.fillStyle(tint[1], 0.32).fillRect(x - 9, y - 88, 18, 100 * t);
            g.fillStyle(white, 0.85).fillRect(x - 3, y - 88, 6, 88 * t);
            star(g, x, y - 88 + t * 88, 14, tint);
          } else if (event.target < 0) {
            restore(g, origin, t, tint);
          } else {
            missile(g, hero, enemy, id, t);
          }
        });
        break;
      }
      case 'hit': {
        const tint = palette[event.id];
        if (event.id === 'ice') {
          this.animate(FREEZE_MS, (t) => frost(g, target, Math.min(1, 6 * (1 - t))));
        }
        this.animate(event.id === 'ice' ? 680 : 360, (t) => {
          burst(g, enemy, tint, this.reduced ? 0.4 : t, event.id === 'ice');
          if (event.id === 'fire' && !this.reduced) {
            for (let i = 0; i < 8; i++) {
              const h = (14 + ((i * 7) % 21)) * (1 - t);
              const x = enemy.x + (i - 3.5) * 5;
              const y = enemy.y + 10 - 24 * t;
              g.fillStyle(tint[0], 1 - t).fillTriangle(x - 5, y, x + 5, y, x + 4, y - h);
              pixel(g, x, y, 6, tint[1], 1 - t);
            }
          }
        });
        this.label(
          target.x,
          target.y - (event.target === 0 ? 84 : 40),
          `−${event.amount}`,
          '#ffef92',
        );
        break;
      }
      case 'heal':
        this.animate(620, (t) => restore(g, origin, this.reduced ? 0.5 : t, green));
        this.label(hero.x, origin.y - 73, `+${event.amount}`, '#85ff9e');
        break;
      case 'counter': {
        const tint = event.absorbed ? palette[this.shield ?? 'mana'] : crimson;
        this.animate(330, (progress) => {
          const t = this.reduced ? 0.5 : progress;
          const a = 1 - t;
          const x = hero.x + (enemy.x - hero.x) * a;
          const y = hero.y + (enemy.y - hero.y) * a;
          g.lineStyle(5, crimson[0], a * 0.6).lineBetween(x, y, hero.x, hero.y);
          g.lineStyle(2, crimson[1], a).lineBetween(x, y, hero.x, hero.y);
          burst(g, hero, tint, t);
        });
        if (event.absorbed) this.label(hero.x, origin.y - 73, `${event.absorbed}`, '#8afaff');
        if (event.damage) {
          this.label(hero.x, origin.y - (event.absorbed ? 92 : 73), `−${event.damage}`, '#ff907c');
        }
        break;
      }
      case 'revive':
        this.animate(480, (t) => restore(g, target, this.reduced ? 0.5 : t, gold));
        break;
    }
  }

  public update(x: number, y: number, shield: Shield, deltaMs: number): void {
    this.aura.clear();
    this.ink.clear();
    this.shield = shield;
    if (!this.reduced) this.phase += deltaMs / 850;
    if (shield) bubble(this.aura, x, y - 25, shield, this.phase);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i];
      effect.elapsed += deltaMs;
      const t = Math.min(1, effect.elapsed / effect.duration);
      effect.draw(t);
      if (t === 1) {
        effect.dispose?.();
        this.effects.splice(i, 1);
      }
    }
  }

  /** Discard pending projectile trails and floating labels when switching heroes. */
  public clear(): void {
    for (const effect of this.effects) effect.dispose?.();
    this.effects.length = 0;
    this.ink.clear();
    this.aura.clear();
    this.shield = null;
  }

  private animate(duration: number, draw: Effect['draw'], dispose?: Effect['dispose']): void {
    this.effects.push({ elapsed: 0, duration, draw, dispose });
  }

  private label(x: number, y: number, value: string, color: string): void {
    const text = this.scene.add
      .text(x, y, value, {
        fontFamily: 'monospace',
        fontSize: '16px',
        fontStyle: 'bold',
        color,
        stroke: '#251327',
        strokeThickness: 4,
        resolution: 2,
      })
      .setDepth(this.depth + 2)
      .setOrigin(0.5, 1);
    this.animate(
      780,
      (t) => {
        if (!this.reduced) text.y = round(y - 22 * (1 - (1 - t) ** 2));
        text.setAlpha(Math.min(1, 3 * (1 - t)));
      },
      () => text.destroy(),
    );
  }
}
