import type { Command, Frame } from './duo';
import { distance, type Motion, type Tile } from './motion';

type Snapshot = Pick<Frame, 'ack' | 'following' | 'auto' | 'continuing'>;
type Pose = Pick<Motion, 'position' | 'progress' | 'facing' | 'moving'>;
const STALE_MS = 650;
const matches = (a: Tile, b: Tile) => a.x === b.x && a.y === b.y;

/**
 * The server's Motion stays authoritative. This copy is only for drawing the
 * hero and following it with the camera. Never query it for an interaction.
 */
export class WalkView {
  private predicted?: Motion;
  private preview?: Tile;
  private sequence?: number;
  private lastAdvance = 0;
  private lastEvidence = 0;
  private lastDraw = 0;
  private position?: Tile;
  private correcting = false;

  reset() {
    this.drop();
    this.position = undefined;
    this.correcting = false;
  }

  private drop() {
    this.predicted = this.preview = this.sequence = undefined;
  }

  setSpeed(percent: number) {
    this.predicted?.setSpeed(percent);
  }

  // While a chord is still forming, the initial direction is provisional.
  press(motion: Motion, x: number, y: number, now: number) {
    if (this.predicted) return;
    const walk = this.start(motion, now);
    if (!walk) return;
    this.preview = { x, y };
    walk.steer(x, y);
  }

  private start(motion: Motion, now: number) {
    this.predicted = motion.fork();
    this.lastAdvance = this.lastEvidence = now;
    this.correcting = false;
    return this.predicted;
  }

  command(motion: Motion, input: Command, stair: Tile, now: number, seq?: number) {
    if (input.type === 'gear' || input.type === 'focus') return;
    if (input.type !== 'steer' && input.type !== 'go' && input.type !== 'stairs') {
      this.drop();
      return;
    }
    const released = input.type === 'steer' && !input.x && !input.y;
    if (this.preview) {
      const provisional = this.preview;
      this.preview = undefined;
      if (input.type === 'steer' && matches(input, provisional)) {
        // Don't queue the first step twice when the chord timer commits.
        this.sequence = seq;
        return;
      }
      // Time a diagonal from the first key, avoiding a one-frame rewind.
      const pressedAt = this.lastEvidence;
      this.drop();
      if (input.type === 'steer' && !released) this.start(motion, pressedAt);
    }
    if (!this.predicted && released) return;
    if (!this.predicted) this.start(motion, now);
    const walk = this.predicted;
    if (!walk) return;
    this.sequence = seq;
    this.lastEvidence = now;
    if (input.type === 'steer') {
      walk.steer(input.x, input.y);
    } else {
      const destination = input.type === 'go' ? input.tile : stair;
      if (!walk.goTo(destination.x, destination.y)) this.drop();
    }
  }

  private reconciled(motion: Motion, frame: Snapshot, now: number) {
    const walk = this.predicted;
    if (!walk || this.preview) return;
    // An older frame may describe the action we have just interrupted.
    if (this.sequence !== undefined && frame.ack !== undefined && frame.ack < this.sequence) return;
    this.lastEvidence = now;
    const next = motion.nextTile;
    const sameTile = matches(walk.tile, motion.tile);
    const sameStep =
      sameTile &&
      next &&
      (walk.nextTile ? matches(next, walk.nextTile) : walk.continuing || walk.target);
    const oneAhead = next && matches(walk.tile, next);
    const oneBehind = walk.nextTile && matches(walk.nextTile, motion.tile);
    // At 20 Hz every fourth tick can finish exactly on a tile. A missing
    // reservation alone doesn't imply a stop or a rejected step.
    const betweenSteps = !next && (motion.target || frame.continuing);
    if (
      !frame.following &&
      !frame.auto &&
      (sameStep ||
        oneAhead ||
        (next && oneBehind) ||
        (betweenSteps && distance(walk.position, motion.tile) <= 1))
    )
      return;
    // Includes a rejected step, a new server route, and the end of a walk.
    this.drop();
    this.correcting = true;
  }

  sample(motion: Motion, now: number, frame?: Snapshot): Pose {
    const elapsed = now - this.lastDraw;
    this.lastDraw = now;
    if (this.position && elapsed > 250) this.reset();
    if (this.predicted && now - this.lastEvidence >= STALE_MS) {
      this.drop();
      this.correcting = true;
    }
    const walk = this.predicted;
    if (walk) {
      // Even if packets stop, never draw more than a tile ahead. The shared
      // Motion handles terrain, closed corners, creatures, boots and A* paths.
      walk.update(now - this.lastAdvance, motion.position);
      this.lastAdvance = now;
      if (frame) this.reconciled(motion, frame, now);
    }
    const source = this.predicted ?? motion;
    const goal = source.position;
    const previous = this.position;
    const gap = previous ? distance(previous, goal) : 0;
    // Walk at the actual step speed between confirmed samples (e.g. follow
    // and auto-approach). Blend corrections quickly, snap large relocations.
    let position = goal;
    if (previous && !this.predicted && gap > 0 && gap <= 1) {
      const diagonal = motion.facing.x && motion.facing.y;
      const duration = this.correcting ? 75 : motion.cardinalMs * (diagonal ? 1.5 : 1);
      const amount = Math.min(1, Math.max(0, elapsed) / (duration * gap));
      if (amount < 1)
        position = {
          x: previous.x + (goal.x - previous.x) * amount,
          y: previous.y + (goal.y - previous.y) * amount,
        };
    }
    if (position === goal) this.correcting = false;
    this.position = position;
    return {
      position,
      progress: source.progress,
      facing: source.facing,
      moving: source.moving || position !== goal,
    };
  }
}
