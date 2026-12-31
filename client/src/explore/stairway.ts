import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import type { Tile } from './motion';

export const STAIR_FRAME = 96;

// Both ends use the same stone arch (frame 1). For the descent, inset the dark
// passage from frame 0 once, keeping the threshold and masonry aligned.
function descent(textures: Phaser.Textures.TextureManager) {
  const key = 'stairs-down';
  if (!textures.exists(key)) {
    const atlas = textures.get('stairs').getSourceImage() as HTMLImageElement;
    const texture = textures.createCanvas(key, STAIR_FRAME, STAIR_FRAME)!;
    const ctx = texture.context;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(atlas, -STAIR_FRAME, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(48, 46, 21, Math.PI, 2 * Math.PI);
    ctx.lineTo(69, 80);
    ctx.lineTo(27, 80);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(atlas, 27, 37, 42, 39, 27, 25, 42, 55);
    ctx.restore();
    texture.refresh();
  }
  return key;
}

/** The Tiled marker is the bottom step. Position and size are identical on both floors. */
export class Stairway {
  private readonly x: number;
  private readonly y: number;
  private readonly torches: Phaser.GameObjects.Graphics;
  private readonly image: Phaser.GameObjects.Image;
  private readonly label: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, tile: Tile, tileSize: number, below: boolean) {
    this.x = tileToPixelX(tile.x, tileSize);
    this.y = tileToPixelY(tile.y, tileSize);
    const { x, y } = this;
    scene.add.ellipse(x, y, 94, 16, 0x100a08, 0.58).setDepth(y - 3);
    this.image = scene.add
      .image(x, y, below ? 'stairs' : descent(scene.textures), below ? 1 : undefined)
      .setOrigin(0.5, 1)
      .setDepth(y - 2);
    this.label = scene.add
      .text(x, y - STAIR_FRAME - 3, below ? '↑  Subir' : '↓  Cavernas', {
        fontFamily: 'Georgia,serif',
        fontSize: '15px',
        fontStyle: 'bold',
        resolution: 2,
        color: '#ffe292',
        stroke: '#1a0e0c',
        strokeThickness: 3,
        backgroundColor: '#1a100ed9',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5, 1)
      .setDepth(y - 1);
    this.torches = scene.add.graphics().setDepth(y - 1);
  }

  private covers(x: number, y: number) {
    return Math.abs(x - this.x) < 45 && y <= this.y + 8 && y > this.y - STAIR_FRAME;
  }

  pick(p: Tile) {
    return (
      this.covers(p.x, p.y) || (this.label.visible && this.label.getBounds().contains(p.x, p.y))
    );
  }

  update(time: number, hero: Tile) {
    const behind = this.covers(hero.x, hero.y - 12) && hero.y < this.y;
    this.label.setVisible(!behind);
    this.image.setAlpha(behind ? 0.45 : 1);
    const g = this.torches.clear();
    for (const side of [-1, 1]) {
      const x = this.x + side * 30;
      const y = this.y - 52;
      const w = 2 * Math.sin(time / 117 + side) + Math.sin(time / 65);
      for (let k = 1; k <= 4; k++) g.fillStyle(0xff9c2a, 0.1).fillCircle(x, y, 4 * k + w);
      g.fillStyle(0xfffc93).fillTriangle(x - 2, y + 2, x + 2, y + 2, x + w * 0.4, y - 5 - w);
    }
  }
}
