import Phaser from 'phaser';
import { surface, cavern } from './havenreach';

export function preloadWorld(scene: Phaser.Scene): void {
  const loaded = new Set<string>();
  for (const { key, map, atlases } of [surface, cavern]) {
    scene.cache.tilemap.add(key, { format: Phaser.Tilemaps.Formats.TILED_JSON, data: map });
    for (const set of atlases) {
      if (loaded.has(set.name)) continue;
      loaded.add(set.name);
      scene.load.spritesheet(set.name, set.url, {
        frameWidth: set.tilewidth,
        frameHeight: set.tileheight,
        margin: set.margin,
        spacing: set.spacing,
      });
    }
  }
}

// Composite at native resolution. The camera still applies the user's zoom
// once. Keep the live renderer for maps too large for a modest mobile texture.
function terrainLayer(scene: Phaser.Scene, { key, atlases, map, props }: typeof surface) {
  const textureKey = 'terrain-' + key;
  const width = map.width * map.tilewidth;
  const height = map.height * map.tileheight;
  const cached = scene.textures.exists(textureKey);
  if (!cached) {
    const tilemap = scene.make.tilemap({ key, insertNull: true });
    const sets = atlases.map((set) => {
      const texture = tilemap.addTilesetImage(set.name);
      if (!texture) throw new Error('Tileset could not be bound: ' + set.name);
      return texture;
    });
    const layers = tilemap.layers.flatMap((layer, i) => {
      const image = tilemap
        .createLayer(i, sets)
        ?.setDepth(-10000 + i)
        .setVisible(layer.visible);
      return image && layer.visible ? [image] : [];
    });
    const texture =
      width <= 2048 &&
      height <= 2048 &&
      scene.textures.addDynamicTexture(textureKey, width, height);
    if (!texture) return false;
    // Only negative-depth decoration is guaranteed to stay under every actor.
    const decorations = props
      .filter((p) => p.depth < 0 && p.set !== 'practice')
      .sort((a, b) => a.depth - b.depth)
      .map((p) => place(scene, p));
    texture.draw([...layers, ...decorations]);
    texture.camera.renderList.length = 0;
    tilemap.destroy();
    for (const prop of decorations) prop.destroy();
  }
  scene.add.image(0, 0, textureKey).setOrigin(0).setDepth(-10000);
  return true;
}

function place(scene: Phaser.Scene, prop: (typeof surface.props)[number]) {
  return scene.add
    .image(prop.x + prop.width / 2, prop.y - prop.height / 2, prop.set, prop.frame)
    .setDisplaySize(prop.width, prop.height)
    .setFlip(prop.flipX, prop.flipY)
    .setAlpha(prop.opacity)
    .setDepth(prop.depth)
    .setName(prop.name);
}

export function buildWorld(scene: Phaser.Scene, world = surface) {
  const cached = terrainLayer(scene, world);
  const tall: Phaser.GameObjects.Image[] = [];
  for (const prop of world.props) {
    if (prop.set === 'practice' || (cached && prop.depth < 0)) continue;
    const image = place(scene, prop);
    if (prop.height >= 64 && prop.depth >= 0) tall.push(image);
  }
  // Fade only a foreground canopy or roof that would hide the player.
  const foreground = tall.map((image) => ({
    image,
    bounds: image.getBounds(),
    alpha: image.alpha,
  }));
  return (x: number, y: number) => {
    for (const { image, bounds, alpha } of foreground) {
      const occludes =
        image.depth > y &&
        bounds.contains(x, y - 25) &&
        Math.abs(image.x - x) < bounds.width * 0.39;
      image.alpha = occludes ? alpha * 0.46 : alpha;
    }
  };
}
