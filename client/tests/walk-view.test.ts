import { describe, expect, it } from 'vitest';
import { Motion, type Tile } from '../src/explore/motion';
import { WalkView } from '../src/explore/walk-view';

const spawn = { x: 2, y: 2 };
const east = { x: 3, y: 2 };
const right = { x: 1, y: 0 };
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < 20 && y < 20;
function client() {
  const motion = new Motion(spawn, inside);
  const view = new WalkView();
  view.sample(motion, 0);
  const draw = (now: number) => view.sample(motion, now);
  const report = (from: Tile, to: Tile | null, progress: number) =>
    motion.display(from, to ? { x: to.x - from.x, y: to.y - from.y } : right, to, progress, null);
  return { view, motion, draw, report };
}

describe('Duo walk presentation', () => {
  it('never moves on a click alone, even after a long wait or rejection', () => {
    const { motion, draw, report } = client();
    expect(motion.goTo(4, 2)).toBe(true);
    expect(draw(100).position).toEqual(spawn);
    report(spawn, null, 0);
    expect(draw(900).position).toEqual(spawn);
    expect(draw(910).moving).toBe(false);
  });

  it('does not rewind when several clicks replace a route while the last packet is behind', () => {
    const { motion, draw, report } = client();
    report(spawn, east, 0.1);
    let x = spawn.x;
    for (let t = 10; t <= 240; t += 10) {
      if (t % 40 === 0) {
        motion.stop();
        expect(motion.goTo(4 + t / 40, 2)).toBe(true);
      }
      if (t === 170) report(spawn, east, 0.4);
      const pose = draw(t);
      expect(pose.position.x).toBeGreaterThanOrEqual(x);
      expect(pose.position.x).toBeLessThanOrEqual(east.x);
      x = pose.position.x;
    }
    expect(x).toEqual(east.x);
    expect(motion.position.x).toBe(2.4);
  });

  it('waits at the reserved end without a walking animation, even when packets stall', () => {
    const { draw, report } = client();
    report(spawn, east, 0.12);
    for (let t = 10; t <= 200; t += 10) draw(t);
    for (const t of [250, 650, 880, 2000]) {
      expect(draw(t)).toMatchObject({ position: east, progress: 0, moving: false });
    }
    report(spawn, east, 0.75);
    expect(draw(2010).position).toEqual(east);
    report(east, null, 0);
    expect(draw(2020).position).toEqual(east);
  });

  it.each([180, 222, 240, 400, 425, 628])(
    'follows a delayed keyboard release at %i ms without inventing a step',
    (duration) => {
      const { motion, view } = client();
      const server = new Motion(spawn, inside);
      const packets = new Map<number, () => void>();
      let x = spawn.x;
      for (let t = 10; t <= 1300; t += 10) {
        if (t === 100) server.steer(1, 0);
        if (t >= duration + 35) server.steer(0, 0);
        if (t % 50 === 0) {
          server.update(50);
          const { tile, facing, nextTile, progress } = server;
          packets.set(t + (t % 100 === 0 ? 70 : 100), () =>
            motion.display(tile, facing, nextTile, progress, null),
          );
        }
        const packet = packets.get(t);
        packet?.();
        const p = view.sample(motion, t, !!packet);
        expect(p.position.x).toBeGreaterThanOrEqual(x);
        expect(p.position.x).toBeLessThanOrEqual((motion.nextTile ?? motion.tile).x);
        x = p.position.x;
      }
      expect(x).toBe(server.tile.x);
      expect(x).toBeGreaterThan(spawn.x);
    },
  );

  it('absorbs coalesced packets one confirmed tile at a time without a forward jump', () => {
    const { draw, report } = client();
    report(spawn, east, 0.2);
    let x = spawn.x;
    for (let t = 10; t <= 700; t += 10) {
      if (t === 160) report({ x: 4, y: 2 }, { x: 5, y: 2 }, 0.35);
      if (t === 300) report({ x: 5, y: 2 }, null, 0);
      const next = draw(t).position.x;
      expect(next - x).toBeGreaterThanOrEqual(0);
      expect(next - x).toBeLessThanOrEqual(0.10001);
      x = next;
    }
    expect(x).toBe(5);
  });

  it('finishes one axis before turning into a newly reserved step', () => {
    const { draw, report } = client();
    report(spawn, east, 0.25);
    for (let t = 10; t <= 140; t += 10) draw(t);
    const south = { x: 3, y: 3 };
    report(east, south, 0.1);
    let turned = false;
    for (let t = 150; t <= 450; t += 10) {
      const { position } = draw(t);
      if (position.y > 2) {
        expect(position.x).toBe(3);
        turned = true;
      }
    }
    expect(turned).toBe(true);
    expect(draw(460).position).toEqual(south);
  });

  it('uses the rendered diagonal phase and changes boot speed without moving the server', () => {
    const { motion, draw, report } = client();
    report(spawn, { x: 3, y: 3 }, 0.1);
    for (let t = 10; t <= 140; t += 10) draw(t);
    const half = draw(150);
    expect(half.position.x).toBeCloseTo(2.5);
    expect(half.position.y).toBeCloseTo(2.5);
    expect(half.progress).toBeCloseTo(0.5);
    motion.setSpeed(25);
    for (let t = 160; t <= 260; t += 10) draw(t);
    expect(draw(270).position).toEqual({ x: 3, y: 3 });
    expect(motion.position).toEqual({ x: 2.1, y: 2.1 });
  });

  it('freezes on disconnect until the new seat snapshot and clears the path on stairs', () => {
    const { view, motion, draw, report } = client();
    report(spawn, east, 0.25);
    const first = draw(16);
    view.disconnected();
    expect(draw(700).position).toEqual(first.position);
    report(east, null, 0);
    expect(view.sample(motion, 710, true).position).toEqual(east);
    view.reset();
    motion.reset({ x: 14, y: 14 });
    expect(draw(720).position).toEqual(motion.tile);
  });
});
