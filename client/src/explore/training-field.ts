import type Phaser from 'phaser';
import type { Encounter } from './encounter';
import { practice } from './havenreach';
import { WARD_ABSORB } from './training';

type Point = { x: number; y: number };

/** Tiled positions also determine where clicks, damage and health bars belong. */
export class TrainingField {
  private figures: {
    body: Phaser.GameObjects.Image;
    feet: Point;
    bar: Phaser.GameObjects.Graphics;
    ring: Phaser.GameObjects.Graphics;
    aid: Phaser.GameObjects.Graphics;
    label: Phaser.GameObjects.Text;
    shake: number;
    primary: boolean;
  }[];

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private reduced: boolean,
  ) {
    this.figures = practice.map((p) => {
      const feet = { x: p.x + p.width / 2, y: p.y - 12 };
      const primary = p.frame === 0;
      scene.add
        .ellipse(feet.x, feet.y + 2, primary ? 32 : 27, 10, 0x30160a, 0.42)
        .setDepth(feet.y - 1);
      const body = scene.add
        .image(feet.x, feet.y + 2, p.set, p.frame)
        .setOrigin(0.5, 1)
        .setDisplaySize(p.width, p.height)
        .setDepth(feet.y);
      const ring = scene.add
        .graphics()
        .setPosition(feet.x, feet.y)
        .setDepth(feet.y - 0.5)
        .lineStyle(2, 0x481b0f)
        .strokeEllipse(0, 1, 34, 13)
        .lineStyle(1.4, 0xffcc50)
        .strokeEllipse(0, 1, 33, 12);
      const bar = scene.add.graphics().setDepth(depth).setPosition(feet.x, feet.y);
      const aid = scene.add
        .graphics()
        .setPosition(feet.x, feet.y)
        .setDepth(feet.y - 0.45)
        .fillStyle(0x45ffab, 0.24)
        .fillEllipse(0, 0, 39, 17)
        .lineStyle(3, 0x063a2e)
        .strokeEllipse(0, 0, 38, 16)
        .lineStyle(1.5, 0x92ffbc)
        .strokeEllipse(0, 0, 38, 16);
      const label = scene.add
        .text(feet.x, feet.y - (primary ? 68 : 47), '', {
          fontFamily: 'Georgia,serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#fff4c3',
          stroke: '#20140b',
          strokeThickness: 3,
          resolution: 2,
        })
        .setOrigin(0.5, 1)
        .setDepth(depth + 1);
      return { body, feet, primary, ring, aid, bar, label, shake: 0 };
    });
  }

  pick(point: Point) {
    return this.figures.findIndex(
      ({ feet, primary }) =>
        Math.abs(point.x - feet.x) <= 16 &&
        point.y <= feet.y + 12 &&
        point.y >= feet.y - (primary ? 84 : 39),
    );
  }

  feet(i: number) {
    const { feet, body } = this.figures[i];
    return { ...feet, body };
  }

  hit(i: number) {
    this.figures[i].shake = 220;
  }

  update(ms: number, encounter: Encounter, hero: Point) {
    this.figures.forEach((fig, i) => {
      const { feet, body, primary, bar, label } = fig;
      const { hp, maxHp, respawnMs, absorb } = encounter.battle.targets[i];
      const selected = encounter.target === i;
      const helping = encounter.supportTarget === i;
      const behind = Math.abs(hero.x - feet.x) < 20 && hero.y < feet.y && hero.y > feet.y - 98;
      const y = primary ? -66 : -42;
      fig.shake = Math.max(0, fig.shake - ms);
      const jiggle = this.reduced ? 0 : Math.sin(fig.shake / 34) * (fig.shake / 220);
      body
        .setRotation(hp ? jiggle * 0.19 : -0.48)
        .setAlpha(!hp ? 0.29 : behind ? 0.42 : fig.shake > 120 ? 0.65 : 1);
      bar.clear();
      fig.ring.setVisible(!helping && selected && hp > 0);
      fig.aid.setVisible(helping && hp > 0);
      const show = primary || selected || hp < maxHp;
      label.setVisible(!behind && (primary || (!hp && selected)));
      if (label.visible) {
        const value = !hp
          ? Math.ceil(respawnMs / 1000) + ' s'
          : hp === maxHp && !helping
            ? 'Muñeco'
            : hp + ' / ' + maxHp;
        if (label.text !== value) label.setText(value);
      }
      if (!behind && show && hp) {
        const w = primary ? 60 : 24;
        bar.fillStyle(0x251309).fillRect(-w / 2 - 2, y - 2, w + 4, 8);
        bar.fillStyle(selected ? 0xf4c674 : 0x956a4b).fillRect(-w / 2 - 1, y - 1, w + 2, 6);
        bar.fillStyle(0x3d1517).fillRect(-w / 2, y, w, 4);
        const fill = Math.ceil((w * hp) / maxHp);
        bar.fillStyle(helping ? 0x119764 : 0xc52727).fillRect(-w / 2, y, fill, 4);
        bar.fillStyle(helping ? 0x7effb2 : 0xff6a4d).fillRect(-w / 2, y, fill, 2);
        if (helping) {
          bar.fillStyle(0x143327).fillRect(-w / 2 - 15, y - 4, 12, 12);
          bar
            .fillStyle(0x9affb8)
            .fillRect(-w / 2 - 11, y - 3, 4, 10)
            .fillRect(-w / 2 - 14, y, 10, 4);
        }
        if (absorb) {
          bar.fillStyle(0x271a0c).fillRect(-w / 2 - 1, y + 6, w + 2, 4);
          bar.fillStyle(0xffdf79).fillRect(-w / 2, y + 7, Math.ceil((w * absorb) / WARD_ABSORB), 2);
        }
      }
    });
  }
}
