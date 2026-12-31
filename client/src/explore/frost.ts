import type Phaser from 'phaser';

type Ink = Phaser.GameObjects.Graphics;
type Sprite = Phaser.GameObjects.Image;
type Point = { x: number; y: number };
export type Aim = Point & { body: Sprite; size?: number };
const { min, max, round, cos, sin, PI, abs } = Math;
const clamp = (n: number) => max(0, min(1, n));
const white = 0xf4ffff;
const cyan = 0x8dffff;
const blue = 0x309aff;
const fogKey = 'spell-cold-vapor';

// A small, soft-edged billow. The lobes break up the edges as puffs overlap.
// Generate once and reuse the same texture for the contrail and the ground fog.
function mistTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(fogKey)) return;
  const tex = scene.textures.createCanvas(fogKey, 64, 48)!;
  const ctx = tex.getContext();
  const image = ctx.createImageData(64, 48);
  const data = image.data;
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 64; x++) {
      const k = (y * 64 + x) * 4;
      const dx = (x - 32) / 31,
        dy = (y - 25) / 22;
      const curl = sin(11 * dx + 3 * dy) + sin(7 * dy - 6 * dx) + 0.45 * cos(24 * dx + 11 * dy);
      const density = clamp(1 - dx * dx - dy * dy + 0.14 * curl);
      data[k] = 158 + 78 * density;
      data[k + 1] = 218 + 36 * density;
      data[k + 2] = 255;
      data[k + 3] = round(220 * density ** 2);
    }
  }
  ctx.putImageData(image, 0, 0);
  tex.refresh();
}

// Canvas has no sprite tint. Cache the practice targets, but take a new
// snapshot of the articulated pose each time a living dragon freezes.
function iceShell(scene: Phaser.Scene, sprite: Sprite, animated: boolean) {
  const { frame } = sprite;
  const key = 'rime-' + sprite.texture.key + '-' + frame.name;
  if (animated || !scene.textures.exists(key)) {
    const { cutX, cutY, cutWidth: w, cutHeight: h } = frame;
    const tex = scene.textures.exists(key)
      ? (scene.textures.get(key) as Phaser.Textures.CanvasTexture)
      : scene.textures.createCanvas(key, w, h)!;
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(
      frame.source.image as Parameters<typeof ctx.drawImage>[0],
      cutX,
      cutY,
      w,
      h,
      0,
      0,
      w,
      h,
    );
    const image = ctx.getImageData(0, 0, w, h);
    const pixels = image.data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (!pixels[i + 3]) continue;
      const x = (i / 4) % w,
        y = Math.floor(i / (4 * w));
      const shine = max(0, cos((x + y * 0.49) * 0.16)) ** 12;
      const value =
        (pixels[i] * 0.3 + pixels[i + 1] * 0.6 + pixels[i + 2] * 0.1) / 255 + 0.18 * shine;
      pixels[i] = 15 + 255 * value ** 1.5;
      pixels[i + 1] = 80 + 241 * value;
      pixels[i + 2] = 171 + 172 * value;
    }
    ctx.putImageData(image, 0, 0);
    tex.refresh();
  }
  return scene.add
    .image(sprite.x, sprite.y, key)
    .setOrigin(sprite.originX, sprite.originY)
    .setDisplaySize(sprite.displayWidth, sprite.displayHeight);
}

function glint(g: Ink, x: number, y: number, r: number, a: number) {
  x = round(x);
  y = round(y);
  r = round(r);
  g.fillStyle(blue, 0.24 * a).fillCircle(x, y, r + 2);
  g.fillStyle(white, a)
    .fillRect(x - r, y - 1, 2 * r, 2)
    .fillRect(x - 1, y - r, 2, 2 * r);
}

// Four planes of a tapered, tilted ice crystal, lit from above and to the left.
function crystal(g: Ink, x: number, y: number, dx: number, dy: number, radius: number, a: number) {
  const r = radius / (Math.hypot(dx, dy) || 1);
  const u = -dy * r,
    v = dx * r;
  const bx = x + dx * 0.26,
    by = y + dy * 0.26;
  const tx = x + dx,
    ty = y + dy;
  const hx = x + dx * 0.56 - u * 0.24,
    hy = y + dy * 0.56 - v * 0.24;
  g.fillStyle(0x145ed0, a).fillTriangle(x, y, bx + u, by + v, tx, ty);
  g.fillStyle(0x40bcff, a).fillTriangle(x, y, bx - u, by - v, tx, ty);
  g.fillStyle(0x82eeff, a).fillTriangle(hx, hy, bx + u, by + v, tx, ty);
  g.fillStyle(white, a).fillTriangle(bx - u, by - v, hx, hy, tx, ty);
  g.lineStyle(1, cyan, a).lineBetween(bx + u, by + v, tx, ty);
}

export class Frost {
  private readonly vapor: Sprite[] = [];
  private used = 0;

  constructor(
    private scene: Phaser.Scene,
    private depth: number,
  ) {}

  beginFrame() {
    for (let i = 0; i < this.used; i++) this.vapor[i].setVisible(false);
    this.used = 0;
  }

  private puff(x: number, y: number, w: number, h: number, a: number, turn: number) {
    if (a < 0.01) return;
    if (!this.vapor[this.used]) {
      mistTexture(this.scene);
      this.vapor.push(this.scene.add.image(x, y, fogKey).setDepth(this.depth));
    }
    this.vapor[this.used++]
      .setVisible(true)
      .setPosition(x, y)
      .setRotation(turn)
      .setDisplaySize(w, h)
      .setAlpha(a);
  }

  flight(g: Ink, from: Point, to: Point, t: number) {
    const dx = to.x - from.x,
      dy = to.y - from.y;
    const rise = min(32, Math.hypot(dx, dy) * 0.18);
    const x = from.x + t * dx,
      y = from.y + t * dy - 4 * rise * t * (1 - t);
    const angle = Math.atan2(dy - 4 * rise * (1 - 2 * t), dx);
    const ux = cos(angle),
      uy = sin(angle);
    for (let i = 0; i < 9; i++) {
      const u = t - i * 0.079;
      if (u < 0) break;
      const px = from.x + u * dx,
        py = from.y + u * dy - 4 * rise * u * (1 - u);
      this.puff(px, py - i + 4 * cos(i + t * 5), 34 + i * 2, 23 + i, 0.89 - 0.08 * i, i);
      glint(g, px + 6 * cos(i * 2), py - i + 8 * sin(i * 2), i % 3 ? 2 : 4, 1 - i / 9);
    }
    g.fillStyle(blue, 0.24).fillCircle(x, y, 17);
    for (const side of [-1, 1]) {
      crystal(
        g,
        x - 22 * ux - 9 * uy * side,
        y - 22 * uy + 9 * ux * side,
        22 * ux,
        22 * uy,
        4,
        0.9,
      );
    }
    crystal(g, x - 24 * ux, y - 24 * uy, 36 * ux, 36 * uy, 9, 1);
    glint(g, x + 4 * ux, y + 4 * uy, 7, 1);
  }

  freeze(aim: () => Aim, reduced: boolean) {
    const { body, size = body.displayHeight } = aim();
    const shell = iceShell(this.scene, body, body.texture.key.startsWith('live-dragon-'));
    // Draw the ice at the creature's depth. A hero on the same row walks in
    // front of the crystals, and can still be seen through a nearer dragon.
    const g = this.scene.add.graphics();
    let shatteredAt: number | undefined;
    const w = size * 0.36 + 6;
    const draw = (progress: number) => {
      if (!body.visible) {
        shatteredAt ??= progress;
        progress = max(progress, 0.82 + progress - shatteredAt);
      }
      g.clear()
        .setDepth(body.depth + 0.04)
        .setAlpha(body.alpha < 0.5 ? 0.38 : 1);
      if (progress >= 1) {
        shell.setVisible(false);
        return;
      }
      const { x, y } = aim();
      const t = reduced ? 0.36 : progress;
      const fade = clamp((1 - progress) * 7);
      const grow = 1 - (1 - clamp(t * 6)) ** 3;
      const split = clamp((t - 0.82) / 0.18);
      shell
        .setPosition(body.x, body.y)
        .setFlipX(body.flipX)
        .setRotation(body.rotation)
        .setVisible(body.visible)
        .setDepth(body.depth + 0.02)
        .setAlpha(body.alpha * 0.87 * fade);
      const ground = y + 2;
      // A flash-free patch of rime spreads out from the impact.
      g.fillStyle(0x3793f3, fade * 0.33).fillEllipse(x, ground, 2.5 * w * grow, 0.59 * w * grow);
      g.fillStyle(cyan, fade * 0.43).fillEllipse(x, ground, 2 * w * grow, w * 0.34);
      if (t < 0.25) {
        const a = 1 - 4 * t;
        g.lineStyle(2, cyan, a).strokeEllipse(x, ground, w * 3 * (1 - a * a), w * (1 - a * a));
        glint(g, x, y - size * 0.4, 21 * a, a);
      }
      // Cold vapor rolls out along the ground, then curls up the flanks.
      for (let i = 0; i < 20; i++) {
        const p = (t * 2.17 + i * 0.382) % 1;
        const side = i % 2 ? -1 : 1;
        const low = i % 4 < 2;
        const drift = low ? 1.55 * p : 0.92 + 0.22 * p + 0.25 * sin(8 * p + i);
        const h = low ? 0.1 * p : 0.78 * p * p;
        const r = (0.6 + p * 0.85) * w;
        this.puff(
          x + side * drift * w * grow,
          ground - h * size - 4 * cos(i + p * 7),
          r * 1.3,
          r * (low ? 0.58 : 1.08),
          fade * sin(PI * p) * (low ? 0.77 : 0.69),
          side * (low ? 0.1 : p * 2),
        );
      }
      // Tall spires leave the middle open so the target remains readable.
      for (let i = -4; i <= 4; i++) {
        const sign = Math.sign(i);
        const s = abs(i);
        const height = [0.12, 0.21, 0.28, 0.48, 0.29][s] * size;
        const length = height * (0.9 + 0.1 * sin(i * 4)) * grow;
        const px = x + i * w * 0.21 + sign * split * w * 0.29;
        const py = ground + w * (0.12 - s * 0.04) + split ** 2 * 13;
        const dx = sign * length * (0.14 + 0.29 * (s % 2 === 0 ? 1 : 0) + split);
        const dy = -length * (1 - split * 0.65);
        crystal(g, px, py, dx, dy, w * 0.17 * grow, fade * 0.95);
        const shine = max(0, cos(14 * t + i * 2.6)) ** 5;
        if (shine > 0.12) glint(g, px + dx, py + dy, 3 + 4 * shine, fade * shine);
      }
      for (let i = 0; i < 26; i++) {
        const seed = i * 2.4;
        const p = (i * 0.618 + t * 1.68) % 1;
        const px = x + w * (1.06 * cos(seed) + 0.18 * sin(p * 7 + i));
        const py = y - size * (1 - p) * 0.87;
        glint(g, px, py, i % 5 ? 1 : 3, sin(p * PI) * fade);
        if (t < 0.26 || split > 0) {
          const u = split || t / 0.26;
          const vx = cos(seed) * w * (1 + 0.43 * sin(i));
          const vy = size * (0.44 + 0.36 * sin(seed));
          const sx = x + vx * (0.12 + u),
            sy = y - size * (split ? 0.16 : 0.39) - vy * u + size * 0.87 * u * u;
          crystal(g, sx, sy, 7 * cos(i + u * 8), 9 * sin(i + u * 8), 2.7, 1 - u * u);
        }
      }
    };
    return {
      draw,
      dispose: () => {
        g.destroy();
        shell.destroy();
      },
    };
  }
}
