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

export function buildWorld(scene: Phaser.Scene, { key, atlases, props } = surface) {
  const tilemap = scene.make.tilemap({ key, insertNull: true });
  const sets = atlases.map((set) => {
    const texture = tilemap.addTilesetImage(set.name);
    if (!texture) throw new Error('Tileset could not be bound: ' + set.name);
    return texture;
  });
  // Native tile layers are culled by the camera. Props are independent images so a
  // player can pass in front of one tree and behind another in the same row.
  tilemap.layers.forEach((layer, i) => {
    tilemap
      .createLayer(i, sets)
      ?.setDepth(-10000 + i)
      .setVisible(layer.visible);
  });
  const tall: Phaser.GameObjects.Image[] = [];
  for (const prop of props) {
    if (prop.set === 'practice') continue; // Rendered by the training scene with live health.
    const image = scene.add
      .image(prop.x + prop.width / 2, prop.y - prop.height / 2, prop.set, prop.frame)
      .setDisplaySize(prop.width, prop.height)
      .setFlip(prop.flipX, prop.flipY)
      .setAlpha(prop.opacity)
      .setDepth(prop.depth)
      .setName(prop.name);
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
