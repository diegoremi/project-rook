import type { TileCoordinate } from '../game/movement/predicted-tile-movement';

export type Tile = Readonly<TileCoordinate>;
export type Walkable = (x: number, y: number) => boolean;

const CARDINAL_MS = 200;
const DIAGONAL_MS = 300;
const DIRECTIONS: Tile[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 1, y: -1 },
  { x: 1, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

// Diagonals count as one tile for interaction range. Travel time is calculated separately.
export const distance = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

// Follow the ray through cell boundaries. A diagonal gap between two rocks is
// closed to sight and contact attacks, just as it is to walking.
export function hasSight(from: Tile, to: Tile, open: Walkable): boolean {
  const dx = Math.abs(to.x - from.x),
    dy = Math.abs(to.y - from.y);
  const sx = Math.sign(to.x - from.x),
    sy = Math.sign(to.y - from.y);
  let x = from.x,
    y = from.y;
  for (let i = 0, j = 0; i < dx || j < dy; ) {
    const crossing = (2 * i + 1) * dy - (2 * j + 1) * dx;
    if (crossing === 0 && (!open(x + sx, y) || !open(x, y + sy))) return false;
    if (crossing <= 0) {
      x += sx;
      i++;
    }
    if (crossing >= 0) {
      y += sy;
      j++;
    }
    if (!open(x, y)) return false;
  }
  return true;
}

function validTile({ x, y }: Tile, walkable: Walkable): boolean {
  return Number.isSafeInteger(x) && Number.isSafeInteger(y) && walkable(x, y);
}

function canStep(from: Tile, to: Tile, walkable: Walkable): boolean {
  if (!walkable(to.x, to.y)) return false;
  // Both edges of a diagonal must be clear, even for click-to-walk.
  return from.x === to.x || from.y === to.y || (walkable(from.x, to.y) && walkable(to.x, from.y));
}

// The cost of a single step, or the minimum travel time across unobstructed ground.
function travelTime(from: Tile, to: Tile): number {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  return Math.min(dx, dy) * DIAGONAL_MS + Math.abs(dx - dy) * CARDINAL_MS;
}

interface Visit {
  tile: Tile;
  elapsed: number;
  estimate: number;
  parent: Visit | null;
}

function key(tile: Tile): string {
  return `${tile.x},${tile.y}`;
}

/** A* on the bounded collision map. Store the result backwards for constant-time pop. */
export function routeTo(start: Tile, goal: Tile, walkable: Walkable): Tile[] | null {
  const open = new Map<string, Visit>();
  const best = new Map<string, number>();
  open.set(key(start), {
    tile: start,
    elapsed: 0,
    estimate: travelTime(start, goal),
    parent: null,
  });
  best.set(key(start), 0);

  while (open.size) {
    let current: Visit | undefined;
    for (const node of open.values()) {
      if (
        !current ||
        node.estimate < current.estimate ||
        (node.estimate === current.estimate && node.elapsed > current.elapsed)
      ) {
        current = node;
      }
    }
    if (!current) break;
    const from = current.tile;
    if (from.x === goal.x && from.y === goal.y) {
      const path: Tile[] = [];
      while (current.parent) {
        path.push(current.tile);
        current = current.parent;
      }
      return path;
    }
    open.delete(key(from));
    for (const direction of DIRECTIONS) {
      const tile = { x: from.x + direction.x, y: from.y + direction.y };
      if (!canStep(from, tile, walkable)) continue;
      const elapsed = current.elapsed + travelTime(from, tile);
      const id = key(tile);
      if (elapsed >= (best.get(id) ?? Infinity)) continue;
      best.set(id, elapsed);
      open.set(id, { tile, elapsed, estimate: elapsed + travelTime(tile, goal), parent: current });
    }
  }
  return null;
}

/** Tile simulation shared by the room, offline play and the visual preview. */
export class Motion {
  private readonly walkable: Walkable;
  private current: Tile;
  private direction: Tile = { x: 0, y: 1 };
  private held: Tile | null = null;
  private queued: Tile | null = null;
  private step: { to: Tile; elapsed: number; duration: number } | null = null;
  private route: Tile[] = [];
  private goal: Tile | null = null;
  private speedMultiplier = 1;

  constructor(spawn: Tile, walkable: Walkable) {
    if (!validTile(spawn, walkable)) throw new RangeError('Invalid or blocked spawn tile');
    this.current = { ...spawn };
    this.walkable = walkable;
  }

  public reset(spawn: Tile) {
    if (!validTile(spawn, this.walkable)) throw new RangeError('Invalid landing tile');
    this.stop();
    this.step = null;
    this.current = { ...spawn };
    this.direction = { x: 0, y: 1 };
  }

  public get tile(): Tile {
    return this.current;
  }

  /** Mirror the worker's step. Input never moves the on-screen player twice. */
  display(tile: Tile, facing: Tile, next: Tile | null, progress: number, goal: Tile | null) {
    if (tile.x !== this.current.x || tile.y !== this.current.y) this.current = tile;
    this.direction = facing;
    this.goal = goal;
    this.step = next ? { to: next, elapsed: progress, duration: 1 } : null;
    this.route.length = 0;
  }

  /** Independent visual rehearsal. Preserve the current reserved step and
   * collision rules, never the server's input queue or a second route. */
  fork(): Motion | undefined {
    if (!validTile(this.current, this.walkable)) return;
    const copy = new Motion(this.current, this.walkable);
    copy.direction = this.direction;
    copy.speedMultiplier = this.speedMultiplier;
    if (this.step) {
      const duration = travelTime(this.current, this.step.to);
      copy.step = { to: this.step.to, elapsed: this.progress * duration, duration };
    }
    return copy;
  }

  public get cardinalMs() {
    return CARDINAL_MS / this.speedMultiplier;
  }

  public setSpeed(percent: number): void {
    this.speedMultiplier = Number.isFinite(percent) && percent > 0 ? 1 + percent / 100 : 1;
  }

  public get position(): Tile {
    if (!this.step) return this.current;
    const t = this.progress;
    return { x: this.current.x + t * this.direction.x, y: this.current.y + t * this.direction.y };
  }

  public get nextTile(): Tile | null {
    return this.step?.to ?? null;
  }

  public get moving(): boolean {
    return this.step !== null;
  }

  /** At an exact step boundary a held key may still have a valid next step. */
  public get continuing(): boolean {
    const input = this.queued ?? this.held;
    if (this.step || !input) return false;
    const { x, y } = this.current;
    return canStep(this.current, { x: x + input.x, y: y + input.y }, this.walkable);
  }

  public get progress(): number {
    return this.step ? this.step.elapsed / this.step.duration : 0;
  }

  public get facing(): Tile {
    return this.direction;
  }

  public face(tile: Tile): void {
    if (this.moving) return;
    const x = Math.sign(tile.x - this.current.x);
    const y = Math.sign(tile.y - this.current.y);
    if (x || y) this.direction = { x, y };
  }

  public get target(): Tile | null {
    return this.goal;
  }

  /** Send the combined keyboard or pad direction. A short tap survives until the next step. */
  public steer(dx: number, dy: number): void {
    if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.max(Math.abs(dx), Math.abs(dy)) > 1)
      return;
    if (!dx && !dy) {
      this.held = null;
      return;
    }
    this.goal = null;
    this.route.length = 0;
    // Releasing one half of a diagonal should not queue an extra cardinal step.
    if ((dx && dx !== this.held?.x) || (dy && dy !== this.held?.y)) {
      this.queued = { x: dx, y: dy };
    }
    this.held = { x: dx, y: dy };
  }

  public goTo(x: number, y: number): boolean {
    this.stop();
    const goal = { x, y };
    if (!validTile(goal, this.walkable)) return false;
    const path = routeTo(this.step?.to ?? this.current, goal, this.walkable);
    if (!path) return false;
    this.route = path;
    this.goal = path.length || this.step ? goal : null;
    return true;
  }

  /** Finish the current step, without advancing beyond its destination. */
  public stop(): void {
    this.held = this.queued = this.goal = null;
    this.route.length = 0;
  }

  public update(deltaMs: number, confirmed?: Tile): void {
    // Scale only future travel, preserving the exact position if boots change mid-step.
    deltaMs *= this.speedMultiplier;
    if (!Number.isFinite(deltaMs)) return;
    while (deltaMs > 0) {
      if (confirmed && !this.step && distance(this.current, confirmed) >= 1) return;
      if (!this.step) this.beginStep();
      const step = this.step;
      if (!step) return;
      // For a preview only, clip the step at the edge of the one-tile
      // envelope. Work in progress units so diagonals keep their full speed.
      if (confirmed && distance(step.to, confirmed) > 1) {
        const { x, y } = this.direction;
        const limit = Math.min(
          1 + x * (confirmed.x - this.current.x),
          1 + y * (confirmed.y - this.current.y),
        );
        step.elapsed = Math.max(
          step.elapsed,
          Math.min(step.elapsed + deltaMs, step.duration * limit),
        );
        return;
      }
      const remaining = step.duration - step.elapsed;
      if (deltaMs < remaining) {
        step.elapsed += deltaMs;
        return;
      }
      deltaMs -= remaining;
      this.current = step.to;
      this.step = null;
      if (!this.route.length) this.goal = null;
    }
  }

  private beginStep(): void {
    const input = this.queued ?? this.held;
    this.queued = null;
    const from = this.current;
    const to = input ? { x: from.x + input.x, y: from.y + input.y } : this.route.pop();
    if (!to) return;
    this.direction = { x: to.x - from.x, y: to.y - from.y };
    if (!canStep(from, to, this.walkable)) {
      this.route.length = 0;
      this.goal = null;
      return;
    }
    this.step = { to, elapsed: 0, duration: travelTime(from, to) };
  }
}
