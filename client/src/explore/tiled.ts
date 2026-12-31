import { CollisionMap } from '../game/maps/CollisionMap';
import { pixelToTileX, pixelToTileY } from '../game/movement/TileMath';

interface Properties {
  properties?: { name: string; value: unknown }[];
}
interface Rect extends Properties {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  visible?: boolean;
}
interface MapObject extends Rect {
  name: string;
  gid?: number;
  point?: boolean;
}
interface Tile extends Properties {
  id: number;
  objectgroup?: { objects: Rect[] };
}

export interface WorldTileset {
  name: string;
  firstgid: number;
  image: string;
  imagewidth: number;
  imageheight: number;
  tilewidth: number;
  tileheight: number;
  margin: number;
  spacing: number;
  columns: number;
  tilecount: number;
  objectalignment?: string;
  tiles?: Tile[];
}

type Layer = {
  id: number;
  name: string;
  visible: boolean;
  opacity: number;
  offsetx?: number;
  offsety?: number;
} & (
  | { type: 'tilelayer'; data: number[]; width: number; height: number }
  | { type: 'objectgroup'; objects: MapObject[] }
);

export interface WorldMap extends Properties {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  orientation: string;
  infinite: boolean;
  tilesets: WorldTileset[];
  layers: Layer[];
}

export interface WorldProp extends Rect {
  set: string;
  frame: number;
  flipX: boolean;
  flipY: boolean;
  depth: number;
  opacity: number;
  name: string;
}

const FLIP_X = 0x80000000;
const FLIP_Y = 0x40000000;
const FLIP_DIAGONAL = 0x20000000;
const GID_MASK = 0x0fffffff;

function property(object: Properties | undefined, key: string) {
  return object?.properties?.find((item) => item.name === key)?.value;
}

function resolveMap(raw: unknown, sources: Record<string, unknown>): WorldMap {
  const map = raw as Omit<WorldMap, 'tilesets'> & {
    tilesets: { firstgid: number; source: string }[];
  };
  if (
    !map ||
    map.infinite ||
    map.orientation !== 'orthogonal' ||
    map.tilewidth !== 32 ||
    map.tileheight !== 32 ||
    !Number.isInteger(map.width) ||
    !Number.isInteger(map.height) ||
    map.width < 1 ||
    map.height < 1 ||
    !Array.isArray(map.tilesets) ||
    !Array.isArray(map.layers)
  ) {
    throw new Error('Expected a finite orthogonal Tiled map with 32 × 32 tiles');
  }

  // Phaser expects inline tilesets. Preserve the TSJ fields and take firstgid from the map.
  const tilesets = map.tilesets.map(({ firstgid, source }) => {
    const set = sources[source] as WorldTileset;
    if (
      !set?.image ||
      !set.name ||
      !Number.isInteger(set.tilecount) ||
      set.tilecount < 1 ||
      !Number.isInteger(firstgid) ||
      firstgid < 1 ||
      !(set.tilewidth > 0 && set.tileheight > 0)
    ) {
      throw new Error('Missing or invalid Tiled atlas: ' + source);
    }
    if (set.objectalignment && !['bottomleft', 'unspecified'].includes(set.objectalignment)) {
      throw new Error('Expected bottom-left object alignment in ' + source);
    }
    return { ...set, firstgid };
  });
  return { ...map, tilesets };
}

function placeProp(object: MapObject, layer: Layer, set: WorldTileset, tile?: Tile): WorldProp {
  const gid = object.gid!;
  if (object.rotation || gid & FLIP_DIAGONAL) {
    throw new Error('Unsupported rotation on ' + object.name + ' in ' + layer.name);
  }
  const width = object.width ?? set.tilewidth;
  const height = object.height ?? set.tileheight;
  const x = object.x + (layer.offsetx ?? 0);
  const y = object.y + (layer.offsety ?? 0);
  const offset = property(object, 'depthOffset') ?? property(tile, 'depthOffset') ?? 0;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !(width > 0 && height > 0) ||
    typeof offset !== 'number'
  ) {
    throw new Error('Invalid tile object dimensions or depthOffset in ' + layer.name);
  }
  return {
    x,
    y,
    width,
    height,
    set: set.name,
    frame: (gid & GID_MASK) - set.firstgid,
    flipX: !!(gid & FLIP_X),
    flipY: !!(gid & FLIP_Y),
    depth: y + (offset * height) / set.tileheight,
    opacity: layer.opacity ?? 1,
    name: object.name ?? '',
  };
}

// Object anchors are at the bottom left. Collision editor coordinates start at the top left.
function transform(rect: Rect, prop: WorldProp, set: WorldTileset): Rect {
  if (rect.rotation) throw new Error('Unsupported rotated collision in ' + set.name);
  const sx = prop.width / set.tilewidth;
  const sy = prop.height / set.tileheight;
  return {
    x: prop.x + (prop.flipX ? set.tilewidth - rect.x - rect.width : rect.x) * sx,
    y: prop.y - prop.height + (prop.flipY ? set.tileheight - rect.y - rect.height : rect.y) * sy,
    width: rect.width * sx,
    height: rect.height * sy,
  };
}

// A cell is covered if the point under the actor's feet (its center) is in the rectangle.
function paint(grid: boolean[][], rect: Rect, blocked: boolean, size: number) {
  const start = (v: number) => Math.max(0, Math.ceil(v / size - 0.5));
  const right = Math.min(grid[0].length, start(rect.x + rect.width));
  const bottom = Math.min(grid.length, start(rect.y + rect.height));
  for (let y = start(rect.y); y < bottom; y++) grid[y].fill(blocked, start(rect.x), right);
}

export function readWorld(raw: unknown, sources: Record<string, unknown>) {
  const map = resolveMap(raw, sources);
  const { width, height, tilewidth: size } = map;
  const grid = Array.from({ length: height }, () => Array<boolean>(width).fill(true));
  const props: WorldProp[] = [];
  const passages: Rect[] = [];
  const obstacles: Rect[] = [];
  let spawn: { x: number; y: number } | undefined;
  let base = true;

  const catalog = new Map<number, { set: WorldTileset; tile?: Tile }>();
  for (const set of map.tilesets) {
    const tiles = new Map(set.tiles?.map((tile) => [tile.id, tile]));
    for (let i = 0; i < set.tilecount; i++) {
      const gid = set.firstgid + i;
      if (catalog.has(gid)) throw new Error('Overlapping tileset GIDs in ' + set.name);
      catalog.set(gid, { set, tile: tiles.get(i) });
    }
  }
  function lookup(gid: number, layer: Layer) {
    const entry = catalog.get(gid & GID_MASK);
    if (!entry || !Number.isInteger(gid) || gid < 1 || gid > 0xffffffff) {
      throw new Error('Invalid GID ' + gid + ' in ' + layer.name);
    }
    return entry;
  }

  for (const layer of map.layers) {
    if (layer.visible === false) continue;
    const layerName = layer.name;
    if (layer.type === 'tilelayer') {
      if (
        !Array.isArray(layer.data) ||
        layer.width !== width ||
        layer.height !== height ||
        layer.data.length !== width * height ||
        layer.offsetx ||
        layer.offsety
      ) {
        throw new Error(
          'Expected a full-sized tile layer with CSV data and no offset: ' + layer.name,
        );
      }
      layer.data.forEach((gid, i) => {
        if (gid === 0) return;
        const { tile } = lookup(gid, layer);
        const blocked = property(tile, 'blocked');
        if (base || typeof blocked === 'boolean')
          grid[Math.floor(i / width)][i % width] = blocked === true;
      });
      base = false;
      continue;
    }
    if (layer.type !== 'objectgroup') throw new Error('Unsupported Tiled layer: ' + layerName);
    for (const obj of layer.objects) {
      if (obj.visible === false) continue;
      if (obj.gid !== undefined) {
        const { set, tile } = lookup(obj.gid, layer);
        const prop = placeProp(obj, layer, set, tile);
        props.push(prop);
        for (const rect of tile?.objectgroup?.objects ?? []) {
          if (rect.visible === false) continue;
          const bucket = property(rect, 'passage') === true ? passages : obstacles;
          bucket.push(transform(rect, prop, set));
        }
      } else {
        const x = obj.x + (layer.offsetx ?? 0);
        const y = obj.y + (layer.offsety ?? 0);
        if (obj.point && obj.name === 'Spawn') {
          if (spawn) throw new Error('Duplicate Spawn point');
          spawn = { x: pixelToTileX(x, size), y: pixelToTileY(y, size) };
        } else if (property(obj, 'blocked') === true) {
          if (obj.rotation) throw new Error('Unsupported rotated rectangle in ' + layer.name);
          obstacles.push({ ...obj, x, y });
        }
      }
    }
  }
  // A bridge opens the river; a barrel on the bridge still stops the player, in any layer order.
  for (const rect of passages) paint(grid, rect, false, size);
  for (const rect of obstacles) paint(grid, rect, true, size);
  const terrain = new CollisionMap(grid);
  if (!spawn || !terrain.canStandAt(spawn.x, spawn.y))
    throw new Error('Missing, out-of-bounds or blocked Spawn point');
  return { map, terrain, spawn, props };
}
