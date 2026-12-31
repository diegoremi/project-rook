import type Phaser from 'phaser';

const { cos, sin, round, min, max, PI } = Math;
const jade = [0x082331, 0x00a797, 0x62ffe2, 0xfffecb];
const magma = [0x3d0923, 0xf02513, 0xffaa1b, 0xfffee3];

/** Draw in world space at the contact point, even if the hero has stepped away. */
export function talonTrail(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  side: number,
  t: number,
  magno: boolean,
  reduced: boolean,
): void {
  if (t <= 0 || t >= 1) return;
  const colors = magno ? magma : jade;
  const fade = 1 - max(0, (t - 0.55) / 0.45) ** 1.6;
  const tail = reduced ? 0 : max(0, (t - 0.53) / 0.47) ** 1.4;
  x = round(x);
  y = round(y) - 27;

  // The middle talon crosses the chest at 22% of the paw animation. The two
  // shorter outer talons pass a fraction earlier and later, fanning apart.
  for (let claw = -1; claw <= 1; claw++) {
    const head = reduced ? 1 : min(1, (t - 0.01 + claw * 0.016) / 0.42);
    const span = claw ? 24 : 30;
    for (let row = -span; row < span; row += 2) {
      const u = (row + span + 1) / (2 * span);
      if (u < tail || u > head) continue;
      const px = x + side * round(row * (0.85 - row * 0.013) + claw * (8 + 2 * u));
      const py = y + row - claw * 6;
      // Taper both ends. Non-overlapping pixel rows keep the fade even.
      const width = Math.sqrt(sin(PI * u) * min(1, (head - u) * 9, (u - tail) * 9));
      const r = round(width * 4);
      g.fillStyle(colors[0], 0.74 * fade).fillRect(px - r - 1, py, 2 * r + 3, 2);
      g.fillStyle(colors[1], fade).fillRect(px - r, py, 2 * r + 1, 2);
      if (r >= 2) g.fillStyle(colors[2], fade).fillRect(px - r + 2, py, 2 * r - 3, 2);
      if (r >= 3) g.fillStyle(colors[3], fade).fillRect(px - 1, py, 2, 2);
    }
  }

  if (reduced || t < 0.18 || t >= 0.78) return;
  const p = (t - 0.18) / 0.6;
  const flash = max(0, 1 - Math.abs(t - 0.22) * 7);
  const tip = x + side * 9;
  const r = round(10 * flash);
  if (r) {
    g.fillStyle(0xffca48, flash).fillRect(tip - r, y - 7, r * 2, 3);
    g.fillStyle(colors[3], flash).fillRect(tip - 1, y - 6 - r, 2, r * 2);
  }
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const reach = 4 + (28 + (i % 3) * 9) * (2 * p - p * p);
    const sx = tip + side * round(cos(angle) * reach);
    const sy = y - 6 + round(sin(angle) * reach * 0.77 + 16 * p * p);
    g.fillStyle(i % 2 ? 0xffc54a : colors[2], 1 - p).fillRect(sx - 1, sy - 1, 4, 4);
    g.fillStyle(colors[3], 1 - p).fillRect(sx, sy, 2, 2);
  }
}
