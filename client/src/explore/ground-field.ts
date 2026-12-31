import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import equipmentUrl from './art/equipment.webp';
import lootUrl from './art/loot.png';
import tradesUrl from './art/trades.png';
import { itemSprite } from './trade-icons';
import type { Rarity } from './equipment';
import type { Pile } from './ground';
import { cavern, surface } from './havenreach';
import { goods, type Stack } from './loot';
import type { Tile } from './motion';

// Match the gem colours on inventory slots.
const tone: Record<Rarity, number> = {
  common: 0xd8d2c1,
  rare: 0x72c7ff,
  veryRare: 0x52edbe,
  epic: 0xcc93ff,
  legendary: 0xffb240,
  unique: 0xff6581,
};

export function preloadGround(scene: Phaser.Scene): void {
  scene.load.spritesheet('ground-gear', equipmentUrl, { frameWidth: 80, frameHeight: 80 });
  scene.load.spritesheet('ground-loot', lootUrl, { frameWidth: 64, frameHeight: 64 });
  scene.load.spritesheet('ground-trades', tradesUrl, { frameWidth: 48, frameHeight: 48 });
}

type Figure = { signature: string; group: Phaser.GameObjects.Container };

export class GroundField {
  private readonly figures = new Map<string, Figure>();
  private readonly preview: Phaser.GameObjects.Graphics;
  private readonly tiles: Phaser.GameObjects.Graphics;
  private readonly size: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly floor: number,
  ) {
    const { map } = floor === 1 ? cavern : surface;
    this.size = map.tilewidth;
    this.tiles = scene.add
      .graphics()
      .setDepth(map.height * map.tileheight + 7)
      .setVisible(false);
    this.preview = scene.add
      .graphics()
      .setDepth(map.height * map.tileheight + 8)
      .setVisible(false);
  }

  showRange(tiles: Tile[]) {
    const marker = this.tiles.clear().setVisible(tiles.length > 0);
    for (const tile of tiles) {
      const x = tile.x * this.size + 2;
      const y = tile.y * this.size + 2;
      const size = this.size - 4;
      marker.fillStyle(0x234e38, 0.13).fillRect(x, y, size, size);
      marker.lineStyle(2, 0x152318, 0.35).strokeRect(x, y, size, size);
      marker.lineStyle(1, 0xdaffb9, 0.65).strokeRect(x, y, size, size);
    }
  }

  /** Refresh only piles whose visible contents changed, even across save reloads. */
  sync(ground: Record<string, Pile>): void {
    const stale = new Set(this.figures.keys());
    for (const [key, { ref, items }] of Object.entries(ground)) {
      if (ref.id !== this.floor) continue;
      const stacks = items.filter((s): s is Stack => !!s);
      const top = stacks.at(-1);
      if (!top) continue;
      stale.delete(key);
      const visible = stacks.slice(-3);
      const count = stacks.length > 1 ? stacks.length : top.count;
      const signature = [count, ...visible.map((s) => s.id)].join('/');
      const existing = this.figures.get(key);
      if (existing?.signature === signature) continue;
      existing?.group.destroy();
      this.figures.set(key, { signature, group: this.draw(ref.tile, visible, count) });
    }
    for (const key of stale) {
      this.figures.get(key)!.group.destroy();
      this.figures.delete(key);
    }
  }

  private draw(tile: Tile, visible: Stack[], count: number) {
    const x = tileToPixelX(tile.x, this.size);
    const y = tileToPixelY(tile.y, this.size);
    const add = this.scene.add;
    // Keep the whole pile below the shadows of characters standing on its tile.
    const group = add.container(x, y).setDepth(y - 2);
    const rarity = goods[visible[visible.length - 1].id].rarity;
    const color = tone[rarity];
    const light = add.graphics();
    light.fillStyle(0x120c11, 0.62).fillEllipse(0, 6, 29, 14);
    for (const radius of [15, 12, 9]) {
      light.fillStyle(color, rarity === 'common' ? 0.08 : 0.2).fillCircle(0, 0, radius);
    }
    group.add(light);
    visible.forEach(({ id }, i) => {
      const layer = visible.length - 1 - i;
      const offset = layer === 1 ? -5 : layer === 2 ? 5 : 0;
      const side = layer ? 22 : 29;
      const { atlas, frame } = itemSprite(id);
      const image = add.image(offset, layer ? 4 : 0, 'ground-' + atlas, frame);
      group.add(image.setDisplaySize(side, side).setAngle(offset * 6));
    });
    if (rarity !== 'common') {
      const glint = add.graphics();
      glint.fillStyle(color, 0.55).fillCircle(10, -10, 3);
      glint.fillStyle(0xfff9db).fillRect(9, -14, 2, 8).fillRect(6, -11, 8, 2);
      group.add(glint);
    }
    if (count > 1) {
      const label = add.text(16, 17, String(count), {
        fontFamily: 'Arial,sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        resolution: 2,
        color: '#fff4ce',
        stroke: '#150e12',
        strokeThickness: 3,
      });
      group.add(label.setOrigin(1, 1));
    }
    return group;
  }

  highlight(tile: Tile | null, valid: boolean): void {
    const g = this.preview.clear().setVisible(!!tile);
    if (!tile) return;
    g.setPosition(tile.x * this.size, tile.y * this.size);
    const color = valid ? 0x86ffbc : 0xff7466;
    const side = this.size - 4;
    g.fillStyle(color, 0.19).fillRect(2, 2, side, side);
    g.lineStyle(4, 0x16111f, 0.65).strokeRect(2, 2, side, side);
    g.lineStyle(2, color).strokeRect(2, 2, side, side);
    if (!valid) {
      g.lineBetween(9, 9, this.size - 9, this.size - 9);
      g.lineBetween(9, this.size - 9, this.size - 9, 9);
    }
  }
}
