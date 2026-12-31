import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import { cavern } from './havenreach';
import type { CorpseMarker } from './loot';

type Point = { x: number; y: number };
type Carcass = {
  body: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  id: number;
};

/** Loot stays on the death tile, even with a live dragon standing on it. */
export class Remains {
  private markers: readonly CorpseMarker[] = [];
  private figures: Carcass[] = [];
  constructor(
    private scene: Phaser.Scene,
    private depth: number,
  ) {}

  update(markers: readonly CorpseMarker[]) {
    if (this.markers === markers) return;
    this.markers = markers;
    for (const f of this.figures) {
      f.body.destroy();
      f.label.destroy();
    }
    this.figures = [];
    const stacks = new Map<string, { body: CorpseMarker; count: number }>();
    for (const body of markers) {
      const key = body.tile.x + ',' + body.tile.y;
      stacks.set(key, { body, count: (stacks.get(key)?.count ?? 0) + 1 });
    }
    for (const {
      body: { id, source, tile },
      count,
    } of stacks.values()) {
      const x = tileToPixelX(tile.x, cavern.map.tilewidth),
        y = tileToPixelY(tile.y, cavern.map.tileheight);
      const size = source ? 127 : 105;
      const body = this.scene.add
        .image(x, y + 11, 'wyrms', source + 2)
        .setOrigin(0.5, 1)
        .setDisplaySize(size, size)
        .setFlipX(!!source)
        .setDepth(1);
      // The lower label remains clickable even when the living sprite overlaps the body.
      const label = this.scene.add
        .text(x, y + 14, count > 1 ? 'Botín × ' + count : 'Botín', {
          fontFamily: 'Georgia,serif',
          fontSize: '15px',
          fontStyle: 'bold',
          resolution: 2,
          color: '#ffe196',
          stroke: '#211005',
          strokeThickness: 2,
          backgroundColor: '#160d0be6',
          padding: { x: 8, y: 3 },
        })
        .setOrigin(0.5, 0)
        .setDepth(this.depth);
      this.figures.push({ id, body, label });
    }
  }

  pick(point: Point, labelsOnly = false) {
    for (let i = this.figures.length - 1; i >= 0; i--) {
      const { id, label, body } = this.figures[i];
      if (
        label.getBounds().contains(point.x, point.y) ||
        (!labelsOnly &&
          Math.abs(point.x - body.x) < body.displayWidth * 0.47 &&
          point.y <= body.y &&
          point.y > body.y - body.displayHeight * 0.46)
      )
        return id;
    }
    return -1;
  }
}
