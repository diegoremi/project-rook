import { describe, expect, it } from 'vitest';
import type { Command } from '../src/explore/duo';
import { Motion, distance } from '../src/explore/motion';
import { WalkView } from '../src/explore/walk-view';

const spawn = { x: 2, y: 2 };
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < 20 && y < 20;
const right = { type: 'steer', x: 1, y: 0 } as const;
const release = { type: 'steer', x: 0, y: 0 } as const;
const stair = { x: 4, y: 2 };
const frame = { auto: false, following: false };

function client(open = inside) {
  const motion = new Motion(spawn, open);
  const view = new WalkView();
  view.sample(motion, 0);
  const send = (input: Command, now: number, seq?: number) =>
    view.command(motion, input, stair, now, seq);
  const draw = (now: number, ack?: number) =>
    view.sample(motion, now, ack === undefined ? undefined : { ...frame, ack }).position;
  return { view, motion, send, draw };
}

describe('Online walk presentation', () => {
  it('shows a key before the chord timer and finishes exactly one tap despite older frames', () => {
    const { view, motion, send, draw } = client();
    view.press(motion, 1, 0, 0);
    expect(draw(16, 0).x).toBeCloseTo(2.08);
    send(right, 26, 1);
    send(release, 30, 2);
    expect(draw(100, 0).x).toBe(2.5);
    expect(draw(200, 1)).toEqual({ x: 3, y: 2 });
    expect(draw(250).x).toBe(3);
    expect(motion.tile).toEqual(spawn);
    expect(motion.nextTile).toBeNull();
    expect(motion.moving).toBe(false);
    motion.reset({ x: 3, y: 2 });
    expect(draw(300, 2)).toEqual(motion.tile);
  });

  it('commits a two-key chord as a diagonal instead of queuing two steps', () => {
    const { view, motion, send, draw } = client();
    view.press(motion, 1, 0, 0);
    const first = draw(16);
    send({ ...right, y: 1 }, 18, 1);
    send(release, 20, 2);
    expect(draw(33).x).toBeGreaterThan(first.x);
    expect(draw(150)).toEqual({ x: 2.5, y: 2.5 });
    expect(draw(300)).toEqual({ x: 3, y: 3 });
    expect(draw(500)).toEqual({ x: 3, y: 3 });
  });

  it('uses live collision rules, including corner blockers and occupied destinations', () => {
    let blocked = true;
    const { send, draw } = client((x, y) => inside(x, y) && !(blocked && x === 3 && y === 2));
    send({ ...right, y: 1 }, 0);
    expect(draw(100)).toEqual(spawn);
    send(right, 100);
    expect(draw(200)).toEqual(spawn);
    blocked = false;
    expect(draw(300).x).toBe(2.5);
  });

  it('bounds prediction to a tile and times it out even with stale acknowledgements', () => {
    const { send, draw } = client();
    send(right, 0, 4);
    for (let t = 50; t < 650; t += 50) expect(draw(t, 3).x).toBeLessThanOrEqual(3);
    expect(draw(650, 3).x).toBeLessThan(3);
    expect(draw(700)).toEqual(spawn);
  });

  it('blends a rejected click back, without ever changing the authoritative path', () => {
    const { send, draw, motion } = client();
    send({ type: 'go', tile: stair }, 0, 9);
    expect(draw(100, 8).x).toBe(2.5);
    const corrected = draw(116, 9).x;
    expect(corrected).toBeGreaterThan(2);
    expect(corrected).toBeLessThan(2.5);
    expect(draw(200)).toEqual(spawn);
    expect(motion.target).toBeNull();
  });

  it('retains the reserved step and updates boot speed without jumping', () => {
    const { view, motion, send, draw } = client();
    motion.display(spawn, right, { x: 3, y: 2 }, 0.25, null);
    send({ type: 'stairs' }, 0, 1);
    expect(draw(50).x).toBe(2.5);
    view.setSpeed(25);
    expect(draw(50).x).toBe(2.5);
    expect(draw(130).x).toBe(3);
    expect(motion.position.x).toBe(2.25);
  });

  it('keeps moving across exact server tick boundaries with delayed snapshots and a release', () => {
    const { view, motion, send, draw } = client();
    const room = new Motion(spawn, inside);
    const packets = new Map<number, () => typeof spawn>();
    send(right, 0, 1);
    room.steer(1, 0);
    let before = spawn.x;
    for (let now = 10; now <= 1000; now += 10) {
      if (now === 710) {
        room.steer(0, 0);
        send(release, now, 2);
      }
      if (now % 50 === 0) {
        room.update(50);
        const { tile, facing, nextTile, progress, continuing } = room;
        if (now === 200) expect(continuing).toBe(true);
        if (now === 800) expect(continuing).toBe(false);
        const ack = now >= 710 ? 2 : 1;
        packets.set(now + 140, () => {
          motion.display(tile, facing, nextTile, progress, null);
          return view.sample(motion, now + 140, { ...frame, ack, continuing }).position;
        });
      }
      const pos = packets.get(now)?.() ?? draw(now);
      expect(pos.x).toBeGreaterThanOrEqual(before);
      expect(distance(pos, motion.position)).toBeLessThanOrEqual(1.000001);
      before = pos.x;
    }
    expect(before).toBe(6);
    expect(before).toBe(room.tile.x);
  });

  it('smooths following at step speed and resets instantly on a floor change or long pause', () => {
    const { view, motion, send, draw } = client();
    motion.display(spawn, right, { x: 3, y: 2 }, 0.25, null);
    expect(view.sample(motion, 16, { ...frame, following: true }).position.x).toBeCloseTo(2.08);
    expect(draw(32).x).toBeCloseTo(2.16);
    expect(draw(50).x).toBeCloseTo(2.25);
    send(right, 50);
    draw(70);
    view.reset();
    motion.reset({ x: 2, y: 3 });
    expect(draw(80)).toEqual(motion.tile);
    send(right, 90, 1);
    draw(120);
    expect(draw(500)).toEqual(motion.tile);
  });
});
