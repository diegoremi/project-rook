import level from './world/havenreach.tmj?raw';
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

export const { map, terrain, props, spawn } = readWorld(JSON.parse(level), sources);
export const atlases = map.tilesets.map((set) => {
  const url = textures['./world/' + set.image];
  if (!url) throw new Error('Missing image in world directory: ' + set.image);
  return { ...set, url };
});
