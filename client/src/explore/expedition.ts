import { cavern, lairs, practice, surface } from './havenreach';
import { Motion, type Tile } from './motion';
import { Encounter } from './encounter';

function floor(world: typeof surface, targets: Tile[]) {
  const motion = new Motion(world.spawn, (x, y) => world.terrain.canStandAt(x, y));
  const encounter = new Encounter(motion, targets, world === cavern ? 'cave' : 'surface');
  return { world, motion, encounter };
}

const distance = (a: Tile, b: Tile) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/** One live simulation per floor. Preserve the state of enemies left behind. */
export class Expedition {
  private town = floor(
    surface,
    practice.map((p) => p.tile),
  );
  private caves = floor(cavern, lairs);
  active = this.town;
  private pendingBody: number | null = null;

  get below() {
    return this.active === this.caves;
  }

  cancel() {
    this.active.encounter.cancel();
    this.pendingBody = null;
  }

  useStairs() {
    this.cancel();
    const { motion, world } = this.active;
    return motion.goTo(world.stair.x, world.stair.y);
  }

  atStairs() {
    const { motion, world } = this.active;
    // Routes to another destination may cross the stair tile on the way.
    return !motion.target && distance(motion.tile, world.stair) === 0;
  }

  changeFloor() {
    const previous = this.active;
    this.cancel();
    this.active = this.below ? this.town : this.caves;
    this.active.encounter.battle.resumeFrom(previous.encounter.battle);
    this.active.motion.reset(this.active.world.spawn);
  }

  restoreCorpse(index: number) {
    this.caves.encounter.battle.restoreCorpse(index);
  }

  withinReach(index: number) {
    const target = this.active.encounter.battle.targets[index];
    return this.below && target?.hp === 0 && distance(this.active.motion.tile, target.tile) <= 2;
  }

  approachBody(index: number) {
    const { encounter, motion } = this.active;
    const target = encounter.battle.targets[index];
    if (!this.below || target?.hp !== 0) return false;
    this.cancel();
    const { x, y } = target.tile;
    const spots: Tile[] = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) spots.push({ x: x + i, y: y + j });
    const cost = (p: Tile) => Math.hypot(p.x - motion.tile.x, p.y - motion.tile.y);
    spots.sort((a, b) => cost(a) - cost(b));
    if (!spots.some((p) => motion.goTo(p.x, p.y))) return false;
    this.pendingBody = index;
    return true;
  }

  arrive() {
    const { motion } = this.active;
    if (this.pendingBody === null || motion.target || motion.moving) return null;
    const index = this.pendingBody;
    this.pendingBody = null;
    if (!this.withinReach(index)) return null;
    motion.face(lairs[index]);
    return index;
  }
}
