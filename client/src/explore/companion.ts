import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import type { PlayerView } from './duo';
import { heroes } from './equipment';
import { frameFor } from './frames';
import type { Aim } from './frost';
import { surface } from './havenreach';
import { WARD_ABSORB } from './training';

const TILE = surface.map.tilewidth;
const CAST_MS = 290;
const SMOOTH_MS = 40;

/** Only the presentation is interpolated. Spell range uses the shared player's actual tile. */
export class Companion {
  private readonly body: Phaser.GameObjects.Image;
  private readonly ring: Phaser.GameObjects.Graphics;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private x = 0;
  private y = 0;
  private pose = 0;
  private hurt = 0;
  private id?: number;

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private readonly reduced: boolean,
  ) {
    this.ring = scene.add.graphics();
    this.body = scene.add
      .image(0, 0, 'heroes', 0)
      .setOrigin(0.5, 54 / 56)
      .setScale(1.16);
    this.bar = scene.add.graphics().setDepth(depth);
    this.label = scene.add
      .text(0, 0, '', {
        fontFamily: 'Georgia,serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#c3ffea',
        stroke: '#111620',
        strokeThickness: 3,
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setDepth(depth + 1);
    this.visible(false);
  }

  private visible(show: boolean) {
    this.body.setVisible(show);
    this.ring.setVisible(show);
    this.bar.setVisible(show);
    this.label.setVisible(show);
  }

  feet(): Aim {
    return { x: this.x, y: this.y, body: this.body };
  }

  pick(point: { x: number; y: number }) {
    if (!this.body.visible) return false;
    const dx = Math.abs(point.x - this.x);
    const dy = point.y - this.y;
    return (dx <= 17 && dy >= -55 && dy <= 3) || (dx <= 30 && dy >= -82 && dy < -55);
  }

  hit() {
    this.hurt = 165;
  }

  cast() {
    this.pose = CAST_MS;
  }

  update(ms: number, player: PlayerView | undefined, selected: boolean, overlap: boolean) {
    if (!player) {
      if (this.body.visible) this.visible(false);
      this.id = undefined;
      this.pose = this.hurt = 0;
      return;
    }
    const { position, facing, progress } = player;
    // Separate silhouettes at shared landings. Snap on entry or after a suspended tab.
    const x = tileToPixelX(position.x, TILE) + (overlap ? 24 : 0);
    const y = tileToPixelY(position.y, TILE) - (overlap ? 6 : 0);
    const snap = this.id !== player.id || Math.hypot(this.x - x, this.y - y) > TILE * 2;
    const blend = snap ? 1 : 1 - Math.exp(-ms / SMOOTH_MS);
    this.x += (x - this.x) * blend;
    this.y += (y - this.y) * blend;
    this.id = player.id;
    if (!this.body.visible) this.visible(true);
    this.pose = Math.max(0, this.pose - ms);
    this.hurt = Math.max(0, this.hurt - ms);
    const thrust = this.reduced || progress ? 0 : Math.sin((Math.PI * this.pose) / CAST_MS);
    const frame = frameFor(player.selected, facing, thrust > 0.25 ? 0.35 : progress);
    const px = Math.round(this.x);
    const py = Math.round(this.y);
    if (Number(this.body.frame.name) !== frame) this.body.setFrame(frame);
    this.body
      .setFlipX(facing.x < 0)
      .setPosition(px + facing.x * thrust * 5, py + facing.y * thrust * 5 - (frame % 3 ? 1 : 0))
      .setRotation(facing.x * thrust * 0.14)
      .setDepth(py)
      .setAlpha(this.hurt ? 0.7 : 1);
    this.ring
      .clear()
      .setPosition(px, py)
      .setDepth(py - 0.5)
      .fillStyle(0x0f111b, 0.45)
      .fillEllipse(0, 0, 31, 9);
    if (selected) {
      this.ring
        .fillStyle(0x45ffab, 0.24)
        .fillEllipse(0, 0, 39, 17)
        .lineStyle(3, 0x063a2e)
        .strokeEllipse(0, 0, 38, 16)
        .lineStyle(1.5, 0x92ffbc)
        .strokeEllipse(0, 0, 38, 16);
    }
    this.nameplate(player, selected, px, py);
  }

  private nameplate({ hero, selected }: PlayerView, focused: boolean, x: number, y: number) {
    const title = heroes[selected] + ' · ' + hero.hp;
    if (this.label.text !== title) this.label.setText(title);
    this.label.setPosition(x, y - 67);
    const fill = Math.ceil((56 * hero.hp) / hero.maxHp);
    this.bar
      .clear()
      .setPosition(x, y - 65)
      .fillStyle(0x101620)
      .fillRect(-30, -2, 60, 8)
      .fillStyle(focused ? 0x91ffb8 : 0x70b2cc)
      .fillRect(-29, -1, 58, 6)
      .fillStyle(0x391620)
      .fillRect(-28, 0, 56, 4)
      .fillStyle(0x119764)
      .fillRect(-28, 0, fill, 4)
      .fillStyle(0x7effb2)
      .fillRect(-28, 0, fill, 2);
    if (focused) {
      this.bar
        .fillStyle(0x143327)
        .fillRect(-42, -4, 12, 12)
        .fillStyle(0x9affb8)
        .fillRect(-38, -3, 4, 10)
        .fillRect(-41, 0, 10, 4);
    }
    if (hero.absorb) {
      const ward = hero.shield === 'ward';
      const width = Math.ceil((56 * hero.absorb) / (ward ? WARD_ABSORB : hero.maxMp));
      this.bar
        .fillStyle(0x101620)
        .fillRect(-30, 6, 60, 4)
        .fillStyle(ward ? 0xffdf79 : 0x8ecbff)
        .fillRect(-28, 6, width, 2);
    }
  }
}
