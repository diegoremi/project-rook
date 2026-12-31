import { describe, expect, it } from 'vitest';
import { paintDragon, type Pose } from '../src/explore/dragon-rig';

const idle: Pose = { time: 0, foot: 1, step: 1, charge: 0, breath: 1, strike: 1, reduced: false };

// Inspect the source cells and joint angles without a DOM or a pixel snapshot.
function frame(magno: boolean, pose: Partial<Pose> = {}) {
  const noop = () => undefined;
  const stack: number[] = [];
  let angle = 0;
  const tail = {} as HTMLCanvasElement;
  const hinges: number[] = [];
  const wings: number[] = [],
    legs: number[] = [],
    heads: number[][] = [];
  const ctx = {
    clearRect: noop,
    translate: noop,
    scale: noop,
    beginPath: noop,
    fill: noop,
    stroke: noop,
    ellipse: noop,
    moveTo: noop,
    quadraticCurveTo: noop,
    lineTo: noop,
    fillRect: noop,
    save() {
      stack.push(angle);
    },
    restore() {
      angle = stack.pop()!;
    },
    rotate(radians: number) {
      angle += radians;
    },
    drawImage(_atlas: unknown, x: number, y: number, width: number) {
      if (_atlas === tail) return hinges.push(angle);
      const column = x / width;
      if (column === 1) wings.push(angle);
      if (column === 2) legs.push(angle);
      if (column >= 3) heads.push([y / width, column]);
    },
  } as unknown as CanvasRenderingContext2D;
  const muzzle = paintDragon(ctx, {} as HTMLImageElement, tail, magno, { ...idle, ...pose });
  return { wings, legs, heads, hinges, muzzle };
}

describe.each([false, true])('animated dragon (magno = %s)', (magno) => {
  it('opens its own jaw on windup, lowers its muzzle for fire and closes on recovery', () => {
    const row = Number(magno);
    const windup = frame(magno, { charge: 0.7 });
    const fire = frame(magno, { breath: 0.3 });
    expect(frame(magno).heads).toEqual([[row, 3]]);
    expect(windup.heads).toEqual([[row, 4]]);
    expect(fire.heads).toEqual([[row, 4]]);
    expect(fire.muzzle.y).toBeGreaterThan(windup.muzzle.y);
    expect(frame(magno, { breath: 0.95 }).heads).toEqual([[row, 3]]);
  });

  it('beats its wings, alternates legs and reaches out for a swipe', () => {
    const rest = frame(magno);
    expect(rest.hinges).toHaveLength(25);
    expect(frame(magno, { time: 640 }).hinges).not.toEqual(rest.hinges);
    expect(frame(magno, { time: 640 }).wings).not.toEqual(rest.wings);
    expect(frame(magno, { step: 0.25, foot: 1 }).legs).not.toEqual(
      frame(magno, { step: 0.25, foot: -1 }).legs,
    );
    expect(frame(magno, { strike: 0.2 }).legs).not.toEqual(rest.legs);
    expect(frame(magno, { strike: 0.95 }).legs).toEqual(rest.legs);
  });

  it('preserves the fire cue with reduced motion while suppressing joint movement', () => {
    const still = frame(magno, { reduced: true });
    expect(frame(magno, { reduced: true, time: 640, step: 0.5, strike: 0.2 })).toEqual(still);
    expect(frame(magno, { reduced: true, breath: 0.3 }).heads).not.toEqual(still.heads);
  });
});
