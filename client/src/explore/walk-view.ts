import { distance, type Motion, type Tile } from './motion';

type Pose = Pick<Motion, 'position' | 'progress' | 'facing' | 'moving'>;
const same = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/**
 * Render the room's reserved step. Motion.stop() finishes that step even
 * when a click, key release or spell changes what comes next. Input must
 * never restart the drawing from the last packet or add an unreserved step.
 */
export class WalkView {
  private position?: Tile;
  private destination?: Tile;
  private lastDraw = 0;
  private waiting = false;

  reset() {
    this.position = this.destination = undefined;
    this.waiting = false;
  }

  disconnected() {
    this.waiting = true;
  }

  sample(motion: Motion, now: number, received = false): Pose {
    if (this.waiting && received) this.reset();
    const elapsed = Math.max(0, now - this.lastDraw);
    this.lastDraw = now;
    const { tile, nextTile } = motion;
    const end = nextTile ?? tile;
    const previous = this.position;
    const last = this.destination;
    if (this.waiting && previous) {
      return { position: previous, facing: motion.facing, progress: 0, moving: false };
    }
    // A burst of packets can advance the room an extra tile between draws.
    // An adjacent cardinal tile has an unambiguous path. Longer gaps or
    // unknown corners require resuming directly at the confirmed position.
    const skipped = last && !same(last, tile) && !same(last, end);
    if (
      !previous ||
      !last ||
      (skipped && Math.abs(last.x - tile.x) + Math.abs(last.y - tile.y) !== 1)
    ) {
      this.position = motion.position;
      this.destination = end;
      return motion;
    }

    // The next reservation can arrive while the final pixels of the old
    // one are still being drawn. Reach the corner before turning.
    const goal = !same(previous, last) ? last : skipped ? tile : end;
    this.destination = goal;
    const gap = distance(previous, goal);
    if (!gap) return { position: goal, facing: motion.facing, progress: 0, moving: false };

    const facing = { x: Math.sign(goal.x - previous.x), y: Math.sign(goal.y - previous.y) };
    const stepMs = motion.stepMs(!!facing.x && !!facing.y);
    // Allow a little catch-up after jitter. Late samples of the same step
    // can never pull the camera backwards, even during a long network stall.
    const stepsToTile = same(goal, tile) ? 0 : same(goal, end) ? -1 : 1;
    const behind = gap + stepsToTile + motion.progress;
    const speed = 1 + Math.min(1, Math.max(0, behind - 0.25));
    const travel = (Math.min(50, elapsed) * speed) / stepMs;
    if (gap <= travel + 1e-6) {
      this.position = goal;
      return { position: goal, facing, progress: 0, moving: false };
    }
    this.position = {
      x: previous.x + facing.x * travel,
      y: previous.y + facing.y * travel,
    };
    return { position: this.position, facing, progress: 1 - gap + travel, moving: true };
  }
}
