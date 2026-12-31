import type Phaser from 'phaser';
import type { Tile } from './motion';

/** The entry point in the editor marks the bottom step, where the actor stands. */
export class Stairway {
  private x: number;
  private y: number;
  private torches: Phaser.GameObjects.Graphics;
  private image: Phaser.GameObjects.Image;
  private label: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    tile: Tile,
    private below: boolean,
  ) {
    this.x = tile.x * 32 + 16;
    this.y = tile.y * 32 + 16;
    const x = this.x,
      y = this.y;
    scene.add.ellipse(x, y, 87, 19, 0x100a08, 0.58).setDepth(y - 3);
    this.image = scene.add
      .image(x, y + 9, 'stairs', below ? 1 : 0)
      .setDisplaySize(88, 88)
      .setOrigin(0.5, 1)
      .setDepth(y - 2);
    this.label = scene.add
      .text(x, y - (below ? 82 : 73), below ? '↑  Subir' : '↓  Cavernas', {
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

  pick(p: Tile) {
    return (
      this.label.getBounds().contains(p.x, p.y) ||
      (Math.abs(p.x - this.x) < 41 && p.y <= this.y + 10 && p.y > this.y - (this.below ? 77 : 67))
    );
  }

  update(time: number, hero: Tile) {
    const behind = this.pick({ x: hero.x, y: hero.y - 12 }) && hero.y < this.y;
    this.label.setVisible(!behind);
    this.image.setAlpha(behind ? 0.45 : 1);
    const g = this.torches.clear();
    for (const side of [-1, 1]) {
      const x = this.x + side * (this.below ? 26 : 31);
      const y = this.y - (this.below ? 37 : 28);
      const w = 2 * Math.sin(time / 117 + side) + Math.sin(time / 65);
      for (let k = 1; k <= 4; k++) g.fillStyle(0xff9c2a, 0.1).fillCircle(x, y, 4 * k + w);
      g.fillStyle(0xfffc93).fillTriangle(x - 2, y + 2, x + 2, y + 2, x + w * 0.4, y - 5 - w);
    }
  }
}
