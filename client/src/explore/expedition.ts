import { cavern, lairs, practice, surface } from './havenreach';
import { CORPSE_REACH } from './ground';
import { distance, Motion, type Tile } from './motion';
import { Encounter } from './encounter';
import type { CorpseMarker } from './loot';

function floor(world: typeof surface, targets: Tile[]) {
  const open = (x: number, y: number) => world.terrain.canStandAt(x, y);
  // Tiled marks the lairs, not permanent obstacles. Only a live actor blocks a tile.
  const occupants: { tile: Tile; hp: number }[] = [];
  const motion = new Motion(
    world.spawn,
    (x, y) => open(x, y) && !occupants.some((t) => t.hp && t.tile.x === x && t.tile.y === y),
  );
  const encounter = new Encounter(
    motion,
    targets,
    world === cavern ? 'cave' : 'surface',
    undefined,
    open,
  );
  if (world === cavern) occupants.push(...encounter.battle.targets);
  return { world, motion, encounter };
}

/** One live simulation per floor. Preserve the state of enemies left behind. */
export class Expedition {
  private town = floor(
    surface,
    practice.map((p) => p.tile),
  );
  private caves = floor(cavern, lairs);
  active = this.town;
  private pendingBody: CorpseMarker | null = null;

  constructor(private readonly bodies: () => readonly CorpseMarker[] = () => []) {}

  get below() {
    return this.active === this.caves;
  }

  get dragonDefeated() {
    return this.caves.encounter.battle.targets.some((enemy) => enemy.respawnMs > 0);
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
    return !motion.target && distance(motion.tile, world.stair) === 0;
  }

  changeFloor() {
    const previous = this.active;
    this.cancel();
    this.active = this.below ? this.town : this.caves;
    this.active.encounter.battle.resumeFrom(previous.encounter.battle);
    this.active.encounter.focusSupport(-1);
    this.active.motion.reset(this.active.world.landing);
  }

  restoreRespawn(source: number, ms: number) {
    this.caves.encounter.battle.restoreRespawn(source, ms);
  }

  closestBody(source: number) {
    const hero = this.active.motion.tile;
    let closest: CorpseMarker | undefined;
    for (const body of this.bodies()) {
      if (
        body.source === source &&
        (!closest || distance(body.tile, hero) <= distance(closest.tile, hero))
      )
        closest = body;
    }
    return closest;
  }

  withinReach(id: number) {
    const body = this.bodies().find((b) => b.id === id);
    return !!body && this.below && distance(this.active.motion.tile, body.tile) <= CORPSE_REACH;
  }

  approachBody(id: number) {
    const body = this.bodies().find((b) => b.id === id);
    if (!this.below || !body) return false;
    this.cancel();
    const { motion } = this.active;
    const { x, y } = body.tile;
    const spots: Tile[] = [];
    for (let i = -CORPSE_REACH; i <= CORPSE_REACH; i++) {
      for (let j = -CORPSE_REACH; j <= CORPSE_REACH; j++) spots.push({ x: x + i, y: y + j });
    }
    const cost = (p: Tile) => Math.hypot(p.x - motion.tile.x, p.y - motion.tile.y);
    spots.sort((a, b) => cost(a) - cost(b));
    if (!spots.some((p) => motion.goTo(p.x, p.y))) return false;
    this.pendingBody = body;
    return true;
  }

  arrive() {
    const { motion } = this.active;
    if (!this.pendingBody || motion.target || motion.moving) return null;
    const body = this.pendingBody;
    this.pendingBody = null;
    if (!this.withinReach(body.id)) {
      // A newly moving creature may have interrupted the original route.
      if (this.bodies().some((b) => b.id === body.id)) this.approachBody(body.id);
      return null;
    }
    motion.face(body.tile);
    return body.id;
  }
}
