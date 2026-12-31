type Ink = CanvasRenderingContext2D;
const jade = {
  edge: '#030e13',
  shade: '#06322e',
  scale: '#095640',
  facet: '#18986d',
  glint: '#91e7b5',
  root: '#825931',
  spike: '#edb76e',
  tip: '#fff4c7',
};
const magma = {
  edge: '#0f0613',
  shade: '#321327',
  scale: '#621629',
  facet: '#cd2b1a',
  glint: '#ff9b32',
  root: '#aa2416',
  spike: '#ff8424',
  tip: '#ffdd70',
};

// Rest directions along the J-shaped spine from hip to barb. Fixed bone
// lengths keep the scales attached as a wave travels down to the free tip.
const angles = [
  176, 175, 173, 167, 163, 155, 147, 136, 122, 106, 89, 72, 55, 38, 27, 16, 9, 5, 3, 2, 0, -3, -6,
  -4, 0,
].map((degrees) => (degrees * Math.PI) / 180);

function spike(ctx: Ink, c: typeof jade, length: number) {
  ctx.fillStyle = c.root;
  ctx.beginPath();
  ctx.moveTo(-3, 0);
  ctx.quadraticCurveTo(-2, length * 0.92, length + 3, length);
  ctx.quadraticCurveTo(4, length * 0.59, 3, 0);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = c.spike;
  ctx.beginPath();
  ctx.moveTo(-2, 1);
  ctx.quadraticCurveTo(0, length * 0.9, length, length - 1);
  ctx.lineTo(2, length * 0.55);
  ctx.lineTo(1, 1);
  ctx.fill();
  ctx.fillStyle = c.tip;
  ctx.fillRect(0, length * 0.49, 2, 1);
}

// One cell per hinge. Paint at double resolution to keep the small highlights
// when Canvas rotates the scales. The 48px cell includes the tilted barb.
const CELL = 48;
const PIXELS = 2 * CELL;
const COLUMNS = 5;
export const TAIL_SIZE = COLUMNS * PIXELS;
const joints = angles.map((rest, i) => {
  const u = i / (angles.length - 1);
  return {
    sx: (i % COLUMNS) * PIXELS,
    sy: Math.floor(i / COLUMNS) * PIXELS,
    angle: rest - 0.08 * u ** 7,
    bend: 0.117 + 0.36 * u ** 4,
    length: 8 - 0.098 * i,
    taper: (1 - u) ** 1.5,
  };
});

export function paintTailAtlas(ctx: Ink, magno: boolean) {
  const c = magno ? magma : jade;
  ctx.save();
  ctx.strokeStyle = c.edge;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  for (let i = 0; i < joints.length; i++) {
    const { sx, sy, length, taper } = joints[i];
    const r = 2 + (magno ? 13 : 12) * taper;
    ctx.save();
    ctx.translate(sx + PIXELS / 2, sy + PIXELS / 2);
    ctx.scale(2, 2);
    if (i === joints.length - 1) {
      ctx.rotate(-1.23);
      spike(ctx, c, magno ? 16 : 14);
    } else {
      // Overlap the scutes at the hinges. The gold band is on the inside of the curl.
      ctx.fillStyle = c.edge;
      ctx.beginPath();
      ctx.ellipse(length * 0.33, 0, length, r + 1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c.shade;
      ctx.beginPath();
      ctx.ellipse(length * 0.44, 0, length, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c.root;
      ctx.beginPath();
      ctx.ellipse(length * 0.44, -r * 0.7, length * 0.67, r * 0.22, -0.1, 0, 2 * Math.PI);
      ctx.fill();
      ctx.fillStyle = c.spike;
      ctx.fillRect(2, -r * 0.83, 3, 1);
      for (let j = -1; j <= 1; j++) {
        const start = j * r * 0.42;
        const offset = j === 0 ? 3 : 0;
        const end = length + offset;
        ctx.fillStyle = c.edge;
        ctx.beginPath();
        ctx.moveTo(-2, start - r * 0.24);
        ctx.lineTo(offset + 5, start - r * 0.18);
        ctx.lineTo(end + 3, start - r * 0.29);
        ctx.lineTo(end - 1, start + r * 0.2);
        ctx.lineTo(-2, start + r * 0.26);
        ctx.fill();
        ctx.fillStyle = c.scale;
        ctx.beginPath();
        ctx.moveTo(-2, start - r * 0.17);
        ctx.lineTo(end + 1, start - r * 0.18);
        ctx.lineTo(end - 2, start + r * 0.14);
        ctx.lineTo(-2, start + r * 0.26);
        ctx.fill();
        ctx.fillStyle = c.facet;
        ctx.beginPath();
        ctx.moveTo(1, start + r * 0.19);
        ctx.lineTo(end, start - r * 0.09);
        ctx.lineTo(end - 3, start + r * 0.17);
        ctx.fill();
        if (j > -1 || i % 3) {
          ctx.fillStyle = c.glint;
          ctx.fillRect(end - 3, start + r * 0.08, 1.5, 1);
        }
      }
      if (i >= 2 && i < 18 && i % 2 === 0) {
        ctx.translate(2, r * 0.67);
        spike(ctx, c, Math.min(i === 2 ? 7 : 9.5, r * 1.12) * (i % 4 ? 1 : 0.78));
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Keep each hinge animated. Only the artwork around its pivot is static. */
export function drawTail(ctx: Ink, atlas: HTMLCanvasElement, phase: number, motion: number): void {
  let x = 0,
    y = 0;
  const poses = joints.map(({ angle, bend, length }, i) => {
    const sway = Math.sin(phase - i * 0.273) * (0.85 + 0.15 * motion);
    const pose = { x, y, angle: angle + bend * sway };
    x += Math.cos(pose.angle) * length;
    y += Math.sin(pose.angle) * length;
    return pose;
  });
  for (let i = joints.length - 1; i >= 0; i--) {
    const { sx, sy } = joints[i];
    const pose = poses[i];
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.rotate(pose.angle);
    ctx.drawImage(atlas, sx, sy, PIXELS, PIXELS, -CELL / 2, -CELL / 2, CELL, CELL);
    ctx.restore();
  }
}
