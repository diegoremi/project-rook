import type Phaser from 'phaser';

type Ink = Phaser.GameObjects.Graphics;
type Point = { x: number; y: number };
type Spell = 'fire' | 'arcane' | 'light';

const { PI, cos, sin, round, min, max } = Math;
const white = 0xfffef4;
const gold = 0xffd65d;
const violet = 0x842bff;
const lilac = 0xf49bff;
const orange = 0xff4908;
const red = 0xcb1807;

function glow(g: Ink, x: number, y: number, r: number, color: number, a: number) {
  for (let i = 4; i > 0; --i)
    g.fillStyle(color, a * (0.26 - i * 0.045)).fillCircle(x, y, (i * r) / 4);
}

function glint(g: Ink, x: number, y: number, size: number, color: number, a: number) {
  const r = max(2, round(size));
  x = round(x);
  y = round(y);
  g.fillStyle(color, a)
    .fillRect(x - r, y - 1, 2 * r, 2)
    .fillRect(x - 1, y - r - 2, 2, 2 * r + 4);
  g.fillStyle(white, a).fillRect(x - 2, y - 2, 4, 4);
}

// The priest's lance falls through a halo. Collapse the beam after the strike.
function sunlight(g: Ink, { x, y }: Point, progress: number, strength: number) {
  const top = y - 92;
  const h = 92 * progress;
  const a = strength;
  g.lineStyle(4, gold, 0.22 * a).strokeEllipse(x, top, 58, 15);
  g.lineStyle(1, white, a).strokeEllipse(x, top, 58, 15);
  for (let i = -2; i <= 2; i++) {
    const w = (i ? 5 : 23) * a;
    g.fillStyle(gold, (i ? 0.31 : 0.19) * a).fillRect(x + i * 10 - w / 2, top, w, h);
  }
  g.fillStyle(gold, 0.72 * a).fillRect(x - 5 * a, top, 10 * a, h);
  g.fillStyle(white, a).fillRect(x - 2 * a, top, 4 * a, h);
  glow(g, x, top + h, 32, gold, a);
  glint(g, x, top + h, 16 * a, gold, a);
}

export function spellFlight(g: Ink, from: Point, to: Point, id: Spell, t: number): void {
  if (id === 'light') return sunlight(g, to, t * t, 1);
  const fire = id === 'fire';
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const length = max(1, Math.hypot(dx, dy));
  const rise = min(32, length * 0.2);
  // Sample a fixed length of wake, even on short casts at melee range.
  const trail = min(t, 72 / length);
  for (let i = 20; i >= 0; i--) {
    const u = t - (trail * i) / 20;
    const a = 1 - i / 21;
    const x = round(from.x + dx * u);
    const y = round(from.y + dy * u - 4 * rise * u * (1 - u));
    if (fire) {
      const lift = round((1 - a) * (11 + 6 * sin(25 * u)));
      const r = round(2 + 9 * a);
      g.fillStyle(red, a).fillRect(x - r, y - lift - r, 2 * r, 2 * r);
      g.fillStyle(orange, a).fillCircle(x, y - lift, r - 1);
      g.fillStyle(gold, a).fillCircle(x, y - lift, 6 * a);
      if (i % 3 === 1)
        g.fillStyle(gold, a).fillRect(x + round(7 * cos(i)), y - lift - 11 - (i % 5) * 2, 3, 3);
    } else {
      const twist = 11 * sin(24 * u - 8 * t);
      g.fillStyle(violet, 0.4 * a).fillCircle(x, y, 7);
      for (const sign of [-1, 1]) {
        const px = round(x + (sign * twist * dy) / length);
        const py = round(y - (sign * twist * dx) / length);
        g.fillStyle(sign > 0 ? lilac : 0xa8ceff, a).fillRect(px - 2, py - 2, 4, 4);
      }
    }
    if (i === 0) {
      glow(g, x, y, 31, fire ? orange : violet, 1);
      if (!fire) g.lineStyle(2, lilac, 0.95).strokeCircle(x, y, 12);
      glint(g, x, y, fire ? 8 : 13, fire ? gold : lilac, 1);
      g.fillStyle(white).fillCircle(x, y, 5);
    }
  }
}

function ignite(g: Ink, { x, y }: Point, t: number) {
  const a = 1 - t;
  const spread = 1 - a ** 4;
  glow(g, x, y, 54, orange, a);
  g.lineStyle(3, gold, a ** 3).strokeEllipse(x, y + 7, 92 * spread, 40 * spread);
  // Curling tongues of flame break into hot cinders, then fall under gravity.
  for (let i = -3; i <= 3; i++) {
    const h = (32 + 17 * cos(i * 3.6)) * a * min(1, 0.45 + 5 * t);
    for (let j = 0; j < 10; j++) {
      const u = j / 10;
      const px = round(x + 9 * i * spread + u * 8 * sin(8 * u - 14 * t + i));
      const py = round(y + 12 - u * h - 37 * t);
      const w = max(2, round(9 * (1 - u) * a));
      g.fillStyle(u > 0.6 ? red : orange, min(1, a * 2)).fillRect(px - w, py, w * 2, 6);
      if (w > 2) g.fillStyle(j < 3 ? 0xfff38e : 0xffaa10, a).fillRect(px - w + 2, py, w * 2 - 4, 5);
    }
  }
  for (let i = 0; i < 19; i++) {
    const px = round(x + sin(i * 2.4) * t * (45 + (i % 5) * 12));
    const py = round(y - t * (40 + i * 6) + t * t * 85);
    g.fillStyle(orange, a).fillRect(px - 1, py - 1, 5, 6);
    g.fillStyle(i % 3 ? gold : white, min(1, 2 * a)).fillRect(px, py, 3, 3);
  }
  g.fillStyle(white, a ** 6).fillCircle(x, y, 18);
}

function discharge(g: Ink, { x, y }: Point, t: number) {
  const a = 1 - t;
  const radius = 12 + 37 * (1 - a ** 4);
  glow(g, x, y, radius, violet, a);
  g.lineStyle(4, violet, a).strokeCircle(x, y, radius);
  g.lineStyle(1, lilac, a).strokeCircle(x, y, radius - 3);
  // Six branching bolts connect the core to the rotating seal.
  for (let i = 0; i < 6; i++) {
    const dir = (i * PI) / 3 + t;
    const dx = cos(dir),
      dy = sin(dir);
    let px = x,
      py = y;
    for (let j = 1; j <= 6; j++) {
      const kink = j === 6 ? 0 : 8 * sin(5 * i + j * 2.6 + t * 22);
      const qx = round(x + ((radius * j) / 6) * dx + kink * dy);
      const qy = round(y + ((radius * j) / 6) * dy - kink * dx);
      g.lineStyle(6, violet, 0.68 * a).lineBetween(px, py, qx, qy);
      g.lineStyle(2, j % 2 ? white : lilac, a).lineBetween(px, py, qx, qy);
      px = qx;
      py = qy;
    }
    glint(g, px, py, 6 * a, lilac, a);
    const r = radius + 8 + 8 * t;
    g.fillStyle(lilac, a).fillTriangle(
      px + 4 * dy,
      py - 4 * dx,
      px - 4 * dy,
      py + 4 * dx,
      x + r * dx,
      y + r * dy,
    );
  }
  glint(g, x, y, 18 * a, white, a);
}

export function spellImpact(g: Ink, center: Point, id: Spell, t: number): void {
  if (t >= 1) return;
  if (id === 'fire') return ignite(g, center, t);
  if (id === 'arcane') return discharge(g, center, t);
  const { x, y } = center;
  const a = 1 - t;
  const radius = 54 * (1 - a ** 4);
  sunlight(g, center, 1, a);
  g.lineStyle(2, gold, a).strokeEllipse(x, y + 4, 2 * radius, 0.62 * radius);
  for (let i = 0; i < 12; i++) {
    const angle = (i * PI) / 6;
    const px = x + radius * cos(angle);
    const py = y + radius * 0.31 * sin(angle);
    const height = (i % 2 ? 38 : 74) * t;
    g.fillStyle(gold, a * 0.48).fillTriangle(px - 2, py, px + 2, py, px, py - height);
    glint(g, px, py - height, i % 2 ? 3 : 6, gold, a);
  }
}
