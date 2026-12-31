import { drawTail } from './dragon-tail';

type Ink = CanvasRenderingContext2D;
type Atlas = Parameters<Ink['drawImage']>[0];
type Point = { x: number; y: number };
const { sin, cos, min, max, PI } = Math;
const ease = (n: number) => {
  const t = min(1, max(0, n));
  return t * t * (3 - 2 * t);
};

export const RIG = { width: 336, height: 292, anchor: 273, scale: 224 };
// The extra canvas around the feet accommodates the wing sweep and curling tail.
const offsetX = RIG.width / 2 - 140;
const offsetY = RIG.anchor - 246;
const CELL = 152;
export type Pose = {
  time: number;
  // -1 or 1 selects the pair swinging forwards. 0 is a neutral stance.
  foot: number;
  step: number;
  charge: number;
  breath: number;
  strike: number;
  reduced: boolean;
};

export const jawOpen = (charge: number, breath: number) => charge >= 0.57 || breath < 0.8;

// Each row in the atlas is one family. The two head drawings have matched
// horn and ear landmarks, but the open mouth needs a taller bounding box.
const torso = 0,
  wing = 1,
  limb = 2,
  shut = 3,
  open = 4;
function part(
  ctx: Ink,
  atlas: Atlas,
  id: number,
  magno: boolean,
  x: number,
  y: number,
  w: number,
  h: number,
  top = 0,
  bottom = 1,
) {
  ctx.drawImage(
    atlas,
    CELL * id,
    CELL * (Number(magno) + top),
    CELL,
    CELL * (bottom - top),
    x,
    y + top * h,
    w,
    h * (bottom - top),
  );
}

// Split each leg across the elbow, leaving an overlapping joint. Distal
// rotation lets the metacarpals travel a longer arc than the shoulder.
function leg(
  ctx: Ink,
  atlas: Atlas,
  magno: boolean,
  x: number,
  y: number,
  floor: number,
  rear: boolean,
  stride: number,
  lift: number,
  strike: number,
) {
  const attack = ease(strike / 0.115) * (1 - ease((strike - 0.205) / 0.46));
  const arc = ease((strike - 0.11) / 0.24);
  const height = (floor - y) / 0.735;
  const width = height * (rear ? 0.78 : 0.63);
  const upper = -stride * 0.26 - attack * (1.57 - 1.02 * arc);
  const lower = -stride * 0.19 - attack * (1.76 - 1.33 * arc);
  const elbowX = -0.29 * width,
    elbowY = 0.23 * height;
  ctx.save();
  ctx.translate(x + stride * 3 + attack * 5, y - lift * 12 - attack * (10 - arc * 6));
  ctx.rotate(upper);
  part(ctx, atlas, limb, magno, -0.53 * width, -0.23 * height, width, height, 0, 0.54);
  ctx.translate(elbowX, elbowY);
  ctx.rotate(lower - upper);
  part(ctx, atlas, limb, magno, -0.24 * width, -0.46 * height, width, height, 0.4);
  ctx.restore();
}

function membrane(
  ctx: Ink,
  atlas: Atlas,
  magno: boolean,
  far: boolean,
  x: number,
  y: number,
  beat: number,
) {
  ctx.save();
  ctx.translate(x, y);
  if (far) ctx.scale(-1, 1);
  // The two roots are on opposite sides of the rib cage. The far wing
  // is seen at a steeper angle and the near one passes over the haunch.
  ctx.rotate(far ? -0.09 + beat * 0.15 : -0.16 + beat * 0.202);
  const w = far ? 91 : 145;
  const h = far ? 158 : 177;
  part(ctx, atlas, wing, magno, -w * 0.957, -h * 0.78, w, h);
  ctx.restore();
}

function head(
  ctx: Ink,
  atlas: Atlas,
  magno: boolean,
  x: number,
  y: number,
  angle: number,
  jaw: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const h = magno ? 87 : 76;
  part(
    ctx,
    atlas,
    jaw ? open : shut,
    magno,
    -37,
    -h * 0.61 - (jaw && magno ? 2 : 0),
    jaw ? 105 : 103,
    h + (jaw ? 12 : 0),
  );
  ctx.restore();
  // Inner edge of the upper fangs, not the bounding box of the sprite.
  const dx = 49,
    dy = magno ? 13 : 10;
  return { x: x + dx * cos(angle) - dy * sin(angle), y: y + dx * sin(angle) + dy * cos(angle) };
}

/** Paint an articulated pose. Return the muzzle relative to the body's
 * bottom-center anchor in native texture pixels, before facing or rotation. */
export function paintDragon(
  ctx: Ink,
  atlas: Atlas,
  tail: HTMLCanvasElement,
  magno: boolean,
  pose: Pose,
): Point {
  const { reduced, charge, breath, strike } = pose;
  const phase = reduced ? 0 : pose.time / (magno ? 448 : 362) + (magno ? 1.53 : 0);
  const lift = reduced ? 0 : sin(PI * pose.step);
  const stride = reduced ? 0 : pose.foot * (2 * ease(pose.step) - 1) * (0.55 + 0.56 * lift);
  const lunge = reduced ? 0 : sin(PI * min(1, strike * 1.4));
  const cast = breath < 1;
  const jet = reduced ? 0 : cast ? 1 - ease((breath - 0.65) / 0.35) : ease((charge - 0.77) / 0.23);
  const inhale = reduced ? 0 : charge * (1 - jet);
  const sway = reduced ? 0 : sin(phase) * 2.4 - lift * 3 - inhale * 4 + lunge * 2;
  const beat = reduced ? 0 : 0.79 * sin(phase - 0.3) + 0.4 * lift + 0.5 * inhale - 0.34 * jet;
  const up = pose.foot === 1 ? lift : 0,
    down = pose.foot === -1 ? lift : 0;
  ctx.clearRect(0, 0, RIG.width, RIG.height);
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.imageSmoothingEnabled = true;
  membrane(ctx, atlas, magno, true, 162, 141 + sway, beat);
  leg(ctx, atlas, magno, 115, 161 + sway, 222, true, stride, up, 1);
  leg(ctx, atlas, magno, 183, 154 + sway, 222, false, -stride, down, 1);
  // Push the far side into shadow without dimming the foreground scales.
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(12,10,32,0.21)';
  ctx.fillRect(-offsetX, -offsetY, RIG.width, RIG.height);
  ctx.restore();
  ctx.save();
  ctx.translate(79, 176 + sway * 0.4);
  drawTail(ctx, tail, phase, max(lift, lunge, jet));
  ctx.restore();
  ctx.save();
  ctx.translate(141, 159 + sway);
  const lean = jet * 0.135 - inhale * 0.055 + lunge * 0.085;
  ctx.rotate(lean);
  part(ctx, atlas, torso, magno, -81, -92, 138, 137);
  ctx.restore();
  leg(ctx, atlas, magno, 81, 169 + sway, 232, true, -stride, down, 1);
  membrane(ctx, atlas, magno, false, 143, 147 + sway, beat);
  leg(ctx, atlas, magno, 147, 161 + sway, 234, false, stride, up, reduced ? 1 : strike);
  const mouth = head(
    ctx,
    atlas,
    magno,
    174 + lean * 82,
    85 + sway + lean * 33,
    (reduced ? 0 : sin(phase - 0.65) * 0.045) + jet * 0.32 - inhale * 0.115 + lunge * 0.16,
    jawOpen(charge, breath),
  );
  ctx.restore();
  return { x: mouth.x - 140, y: mouth.y - 246 };
}
