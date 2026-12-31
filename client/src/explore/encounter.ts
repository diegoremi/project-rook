import type { Motion, Tile } from './motion';
import { Training, type Floor } from './training';

const distance = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** A requested attack may have to wait for the current step, or for a route into range. */
export class Encounter {
  readonly battle: Training;
  private pending: number | null = null;
  target = 0;

  constructor(
    private readonly motion: Motion,
    targets: readonly Tile[],
    floor: Floor = 'surface',
    previous?: Training,
  ) {
    this.battle = new Training(targets, floor, previous);
  }

  select(index: number) {
    this.cancel();
    this.battle.select(index);
  }

  cancel() {
    if (this.pending !== null) this.motion.stop();
    this.pending = null;
  }

  private nearest(): number {
    let index = -1;
    let best = Infinity;
    this.battle.targets.forEach(({ tile, hp }, i) => {
      const range = distance(this.motion.tile, tile);
      if (hp && range < best) {
        index = i;
        best = range;
      }
    });
    return index;
  }

  request(slot: number, target?: number): string | null {
    const { battle, motion } = this;
    const skill = battle.skills[slot];
    if (!skill) return null;
    if (battle.remaining(slot)) return 'Habilidad en recarga';
    if (battle.hero.mp < skill.cost) return 'Falta maná';
    if (!skill.range) return battle.cast(slot, motion.tile, -1);
    // Keep the chosen practice dummy; in the cave follow the closest living dragon.
    target ??=
      battle.floor === 'surface' && battle.targets[this.target]?.hp ? this.target : this.nearest();
    const enemy = battle.targets[target];
    if (!enemy) return 'No hay objetivos activos';
    if (!enemy.hp) return this.unavailable();
    this.target = target;
    motion.stop();
    this.pending = slot;
    return this.approach();
  }

  private unavailable(): string {
    return this.battle.floor === 'cave'
      ? 'El dragón ya ha caído'
      : 'El objetivo se está recuperando';
  }

  private approach(): string | null {
    const { battle, motion, pending, target } = this;
    if (pending === null || motion.moving || motion.target) return null;
    this.pending = null;
    const enemy = battle.targets[target];
    if (!enemy.hp) return this.unavailable();
    const range = battle.skills[pending].range;
    if (distance(motion.tile, enemy.tile) <= range) {
      const feedback = battle.cast(pending, motion.tile, target);
      if (!feedback) motion.face(enemy.tile);
      return feedback;
    }
    // If the closest edge is blocked, try another open tile. A frontal melee position
    // is particularly useful for hitting a whole row of practice targets at once.
    const candidates: Tile[] = [];
    for (let r = range; r > 0; r--) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          candidates.push({ x: enemy.tile.x + dx, y: enemy.tile.y + dy });
        }
      }
    }
    const score = (cell: Tile) =>
      Math.hypot(motion.tile.x - cell.x, motion.tile.y - cell.y) +
      (range === 1 && cell.x !== enemy.tile.x && cell.y !== enemy.tile.y ? 1 : 0);
    candidates.sort((a, b) => score(a) - score(b));
    for (const p of candidates) {
      if (motion.goTo(p.x, p.y)) {
        this.pending = pending;
        return null;
      }
    }
    return 'No hay camino hasta el objetivo';
  }

  update(ms: number): string | null {
    this.motion.update(ms);
    this.battle.update(ms, this.motion.tile);
    return this.approach();
  }
}
