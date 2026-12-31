import { Frost, type Aim } from './frost';
import { spellFlight, spellImpact } from './sorcery';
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

function arrowFlight(g: Ink, from: Point, to: Point, t: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const arc = Math.min(42, Math.hypot(dx, dy) * 0.21);
  const tint = palette.arrow;
  // Sample the same parabola backwards for a continuous tail, even on slow frames.
  for (let i = 9; i >= 0; i--) {
    const u = t - i * 0.035;
    if (u < 0) continue;
    const x = from.x + u * dx;
    const y = from.y + u * dy - 4 * arc * u * (1 - u);
    const radius = (10 - i) * 0.4;
    g.fillStyle(tint[0], 0.24).fillCircle(x, y, radius * 1.6);
    pixel(g, x, y, radius, tint[1], 1 - i * 0.09);
    if (i > 0) {
      if (i % 2) pixel(g, x + 5 * sin(i * 8), y - i, 3, tint[1]);
    } else {
      arrow(g, x, y, Math.atan2(dy - 4 * arc * (1 - 2 * u), dx), tint);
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

function burst(g: Ink, { x, y }: Point, tint: Tint, t: number) {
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
    pixel(g, px, py + 9 * t * t, 2 + 4 * a, i % 2 ? white : tint[1], a);
  }
}

// A resisted fireball breaks up on the scales instead of engulfing the dragon.
function deflect(g: Ink, { x, y }: Point, t: number) {
  const fade = 1 - t;
  star(g, x, y, 10 * fade, palette.fire, fade);
  for (let i = 0; i < 12; i++) {
    const dx = (i % 2 ? 1 : -1) * (9 + 5 * (i % 6));
    const dy = 48 * t * t - (18 + 7 * (i % 5)) * t;
    pixel(g, x + dx * t, y + dy, 4 * fade, i % 3 ? gold[1] : palette.fire[0], fade);
  }
}

function criticalBurst(g: Ink, { x, y }: Point, t: number) {
  const fade = 1 - t;
  const r = 12 + 44 * (1 - fade ** 3);
  for (let i = 0; i < 10; i++) {
    const angle = (tau * i) / 10 + 0.24;
    const px = x + cos(angle) * r;
    const py = y + sin(angle) * r * 0.8;
    if (i % 2) star(g, px, py, 7 * fade, gold, fade);
    else {
      const dx = cos(angle) * 22 * fade,
        dy = sin(angle) * 22 * fade;
      g.lineStyle(4, gold[0], fade).lineBetween(px - dx, py - dy, px + dx, py + dy);
      g.lineStyle(2, white, fade).lineBetween(px - dx, py - dy, px + dx, py + dy);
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

// A short ribbon distinguishes a blessing from the priest's falling lance.
function blessing(g: Ink, from: Point, to: Point, tint: Tint, t: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const span = Math.hypot(dx, dy);
  const rise = Math.min(32, span * 0.23);
  const front = Math.min(1, t * 1.7);
  const alpha = Math.min(1, (1 - t) * 2.5);
  const steps = Math.max(1, Math.ceil(span / 3));
  for (let i = 0; i <= steps; i++) {
    const u = (front * i) / steps;
    const x = from.x + u * dx;
    const y = from.y + u * dy - 4 * rise * u * (1 - u);
    const light = alpha * (0.35 + (0.65 * i) / steps);
    pixel(g, x, y, 7, tint[0], light * 0.4);
    pixel(g, x, y, 3, tint[1], light);
    if (i % 4 === 0) pixel(g, x, y + sin(u * 15 - t * 8) * 7, 2, white, light);
    if (i === steps) star(g, x, y, 9, tint, alpha);
  }
  star(g, from.x, from.y, 6, tint, alpha);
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
  private readonly frost: Frost;
  private readonly effects: Effect[] = [];
  private readonly labelSlots = new Set<string>();
  private phase = 0;
  private shield: Shield = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly reduced: boolean,
    private readonly depth: number,
    private readonly feet: (index: number) => Aim,
  ) {
    this.aura = scene.add.graphics().setDepth(depth);
    this.ink = scene.add.graphics().setDepth(depth + 1);
    this.frost = new Frost(scene, depth + 0.5);
  }

  public incoming({ x, y }: Point, damage: number, absorbed: number, swipe = false, peer = false) {
    const hero = { x, y: y - 25 };
    const tint = absorbed ? palette[this.shield ?? 'mana'] : crimson;
    if (!swipe || absorbed)
      this.animate(350, (t) => burst(this.ink, hero, tint, this.reduced ? 0.55 : t));
    if (peer) y -= 18;
    if (absorbed) this.label(x, y - 73, String(absorbed), '#8afaff');
    if (damage) this.label(x, y - (absorbed ? 92 : 73), '−' + damage, '#ff907c');
  }

  public play(event: TrainingEvent, origin: Point): void {
    const g = this.ink;
    const hero = { x: origin.x, y: origin.y - 25 };
    const index = event.target ?? -1;
    const aim = () => this.feet(index);
    const target = index >= 0 ? aim() : origin;
    const center = () => {
      if (index < 0) return hero;
      const { x, y, body, size = body.displayHeight } = aim();
      return {
        x,
        y: y - size * (size > 80 || index === 0 ? 0.43 : 0.25),
      };
    };
    const enemy = center();
    switch (event.type) {
      case 'cast': {
        const { id, delay } = event;
        if (index >= 0 && (id === 'heal' || id === 'ward')) {
          this.animate(460, (t) => blessing(g, hero, enemy, palette[id], this.reduced ? 0.6 : t));
          if (id === 'ward')
            this.animate(500, (t) => restore(g, target, this.reduced ? 0.5 : t, gold));
          break;
        }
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
          } else if (id === 'light' || id === 'arcane' || id === 'fire') {
            spellFlight(g, hero, center(), id, t);
          } else if (id === 'ice') {
            this.frost.flight(g, hero, center(), t);
          } else if (event.target < 0) {
            restore(g, origin, t, tint);
          } else {
            arrowFlight(g, hero, center(), t);
          }
        });
        break;
      }
      case 'hit': {
        const { id } = event;
        if (event.affinity === 'resistant') {
          this.animate(360, (t) => deflect(g, enemy, this.reduced ? 0.4 : t));
        } else if (id === 'ice') {
          const ice = this.frost.freeze(aim, this.reduced);
          this.animate(FREEZE_MS, ice.draw, ice.dispose);
        } else if (id === 'fire' || id === 'arcane' || id === 'light') {
          this.animate(680, (t) => spellImpact(g, center(), id, this.reduced ? 0.33 : t));
        } else {
          this.animate(360, (t) => burst(g, enemy, palette[id], this.reduced ? 0.4 : t));
        }
        if (event.critical && !this.reduced) this.animate(400, (t) => criticalBurst(g, enemy, t));
        if (event.absorbed) {
          this.animate(360, (t) => burst(g, enemy, gold, this.reduced ? 0.4 : t));
          this.label(target.x, target.y - 88, `Barrera · ${event.absorbed}`, '#ffe687', index);
        }
        if (event.amount) this.showDamage(event, aim());
        break;
      }
      case 'heal':
        this.animate(620, (t) => restore(g, target, this.reduced ? 0.5 : t, green));
        this.label(
          target.x,
          target.y - (index < 0 ? 73 : 88),
          `+${event.amount}`,
          '#85ff9e',
          index,
        );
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

  public update(
    x: number,
    y: number,
    shield: Shield,
    deltaMs: number,
    warded?: number,
    companion?: Point & { shield: Shield },
  ): void {
    this.aura.clear();
    this.ink.clear();
    this.frost.beginFrame();
    this.shield = shield;
    if (!this.reduced) this.phase += deltaMs / 850;
    if (shield) bubble(this.aura, x, y - 25, shield, this.phase);
    if (companion?.shield)
      bubble(this.aura, companion.x, companion.y - 25, companion.shield, this.phase);
    if (warded !== undefined && warded >= 0) {
      const ally = this.feet(warded);
      bubble(this.aura, ally.x, ally.y - 30, 'ward', this.phase);
    }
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
    this.frost.beginFrame();
    this.aura.clear();
    this.shield = null;
  }

  private animate(duration: number, draw: Effect['draw'], dispose?: Effect['dispose']): void {
    this.effects.push({ elapsed: 0, duration, draw, dispose });
  }

  // Shield absorption, net damage and healing can all land on the same frame.
  private reserveLabel(target: number) {
    let slot = 0;
    while (this.labelSlots.has(target + '/' + slot)) slot++;
    const key = target + '/' + slot;
    this.labelSlots.add(key);
    return { slot, release: () => this.labelSlots.delete(key) };
  }

  private showDamage(event: Extract<TrainingEvent, { type: 'hit' }>, { x, y, size, body }: Aim) {
    const { target, amount, critical, affinity } = event;
    const caption =
      affinity === 'weak' ? 'Muy eficaz' : affinity === 'resistant' ? 'Resistido' : '';
    const color = critical
      ? '#ffdf56'
      : affinity === 'weak'
        ? '#92faff'
        : affinity === 'resistant'
          ? '#ffc6a9'
          : '#ffef92';
    const { slot, release } = this.reserveLabel(target);
    if (size) {
      x += (body.flipX ? 1 : -1) * (slot === 0 ? 24 : slot === 1 ? -62 : 91);
      y -= size * 0.55;
    } else {
      if (target) x += target === 1 ? -11 : 11;
      y -= (target === 0 ? 84 : 48) + (critical ? 14 : 0) + slot * 40;
    }
    const text = this.scene.add
      .text(x, y, '−' + amount, {
        fontFamily: 'Georgia, serif',
        fontSize: critical ? '26px' : caption ? '22px' : '18px',
        fontStyle: 'bold',
        color,
        stroke: '#1b101c',
        strokeThickness: 5,
        resolution: 2,
      })
      .setDepth(this.depth + 2)
      .setOrigin(0.5, 1);
    const detail = [critical ? '¡CRÍTICO!' : '', caption].filter(Boolean).join('\n');
    const note = detail
      ? this.scene.add
          .text(x, y, detail, {
            fontFamily: 'system-ui, sans-serif',
            fontSize: size ? '13px' : '10px',
            fontStyle: 'bold',
            align: 'center',
            color,
            stroke: '#1b101c',
            strokeThickness: 4,
            resolution: 2,
          })
          .setDepth(this.depth + 2)
          .setOrigin(0.5, 0)
      : null;
    this.animate(
      detail ? 1240 : 780,
      (t) => {
        const scale = this.reduced || !critical ? 1 : 1 + 0.32 * Math.max(0, 1 - t * 5);
        const top = this.reduced ? y : round(y - 23 * (1 - (1 - t) ** 2));
        const alpha = Math.min(1, 4 * (1 - t));
        text.setY(top).setScale(scale).setAlpha(alpha);
        note?.setY(top - 2).setAlpha(alpha);
      },
      () => {
        release();
        text.destroy();
        note?.destroy();
      },
    );
  }

  private label(x: number, y: number, value: string, color: string, target = -1): void {
    const reservation = target >= 0 ? this.reserveLabel(target) : null;
    if (reservation) y -= reservation.slot * 40;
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
      () => {
        reservation?.release();
        text.destroy();
      },
    );
  }
}
