import level from './world/havenreach.tmj?raw';
import underground from './world/caverns.tmj?raw';
import { readWorld } from './tiled';

// Keep the editor files authoritative. A Vite import brings both fresh TSJ files
// and their texture URLs into the next build, without a second exported map.
const files = import.meta.glob<string>('./world/*.tsj', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const textures = import.meta.glob<string>('./world/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const sources = Object.fromEntries(
  Object.entries(files).map(([path, value]) => [path.slice('./world/'.length), JSON.parse(value)]),
);

function loadLevel(key: string, data: string, stairs: string) {
  const world = readWorld(JSON.parse(data), sources);
  const { map, terrain } = world;
  const atlases = map.tilesets.map((set) => {
    const url = textures['./world/' + set.image];
    if (!url) throw new Error('Missing image in world directory: ' + set.image);
    return { ...set, url };
  });
  function marker(name: string) {
    for (const layer of map.layers) {
      if (!layer.visible || layer.type !== 'objectgroup') continue;
      const obj = layer.objects.find((o) => o.visible !== false && o.name === name && !o.gid);
      if (obj)
        return {
          x: Math.floor((obj.x + (layer.offsetx ?? 0) + obj.width / 2) / map.tilewidth),
          y: Math.floor((obj.y + (layer.offsety ?? 0) + obj.height / 2) / map.tileheight),
        };
    }
    throw new Error('Missing ' + name + ' in ' + key);
  }
  const stair = marker(stairs);
  // Both flights face south. Keep the exit next to its step when the marker moves in Tiled.
  const landing = { x: stair.x, y: stair.y + 1 };
  if (!terrain.canStandAt(stair.x, stair.y)) throw new Error('Blocked stair in ' + key);
  if (!terrain.canStandAt(landing.x, landing.y)) throw new Error('Blocked stair landing in ' + key);
  if (stair.x === world.spawn.x && stair.y === world.spawn.y)
    throw new Error('Spawn must be separate from stairs in ' + key);
  return { ...world, key, atlases, stair, landing, marker };
}
export const surface = loadLevel('havenreach', level, 'StairsDown');
export const cavern = loadLevel('caverns', underground, 'StairsUp');
export const { map, terrain, props, spawn } = surface;
export const lairs = ['Dragon', 'Magno'].map(cavern.marker);

// Frame 0 is the sparring dummy. Other practice objects are passive archery targets.
// A tile object's base is the bottom of the tile containing its collision footprint.
export const practice = props
  .filter((prop) => prop.set === 'practice')
  .sort((a, b) => a.frame - b.frame)
  .map((prop) => ({
    ...prop,
    tile: {
      x: Math.floor((prop.x + prop.width / 2) / map.tilewidth),
      y: Math.floor((prop.y - 1) / map.tileheight),
    },
  }));
