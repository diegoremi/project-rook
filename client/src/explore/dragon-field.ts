import type Phaser from 'phaser';
import type { Encounter } from './encounter';
import type { Tile } from './motion';
import { DragonFire } from './dragon-fire';
import { lairs } from './havenreach';

type Point = { x: number; y: number };

function figure(scene: Phaser.Scene, tile: Tile, index: number, depth: number) {
  const x = tile.x * 32 + 16,
    y = tile.y * 32 + 16;
  const size = index ? 192 : 155;
  const shadow = scene.add.ellipse(x, y, size * 0.92, size * 0.22, 0x040415, 0.64).setDepth(y - 1);
  const light = scene.add
    .graphics()
    .setPosition(x, y)
    .setDepth(y - 0.5);
  const body = scene.add
    .image(x, y + 10, 'wyrms', index)
    .setDepth(y)
    .setOrigin(0.5, 1);
  const bar = scene.add.graphics().setDepth(depth);
  const label = scene.add
    .text(x, y - size, '', {
      fontFamily: 'Georgia, serif',
      fontSize: '17px',
      fontStyle: 'bold',
      color: '#fff4c6',
      stroke: '#0c0711',
      strokeThickness: 4,
      resolution: 2,
    })
    .setDepth(depth + 1)
    .setOrigin(0.5, 1);
  const sparks = scene.add.graphics().setDepth(depth - 1);
  return { body, label, x, y, size, shadow, light, bar, sparks, shake: 0, roar: 0, alive: true };
}

type Figure = ReturnType<typeof figure>;

function mouth({ body, size }: Figure, i: number) {
  return {
    x: body.x + (body.flipX ? -1 : 1) * size * (i ? 0.32 : 0.345),
    y: body.y - size * (i ? 0.68 : 0.56),
  };
}

export class DragonField {
  private figures: Figure[];
  private fire: DragonFire;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    depth: number,
    private reduced: boolean,
    private looted: (i: number) => boolean,
  ) {
    this.figures = lairs.map((tile, i) => figure(scene, tile, i, depth));
    this.fire = new DragonFire(scene, depth - 2, reduced);
  }

  pick(p: Point) {
    return this.figures.findIndex(({ x, y, body, label, alive }) => {
      const w = body.displayWidth;
      return (
        label.getBounds().contains(p.x, p.y) ||
        (Math.abs(p.x - x) < w * 0.47 && p.y < y + 16 && p.y > y - w * (alive ? 0.91 : 0.45))
      );
    });
  }

  feet(i: number) {
    const { x, y, size } = this.figures[i];
    return { x, y: y - size * 0.23 };
  }

  hit(i: number) {
    this.figures[i].shake = 200;
  }

  breathe(i: number, tiles: readonly Tile[]) {
    const fig = this.figures[i];
    fig.roar = 480;
    this.fire.breath(mouth(fig, i), tiles);
  }

  private illuminate(fig: Figure, i: number, charge: number) {
    const { sparks, light, size, x, y } = fig;
    const color = i ? 0xff520d : 0x36efac;
    const t = this.time;
    light.clear();
    sparks.clear();
    if (!fig.alive) return;
    for (let k = 0; k < 5; k++) {
      light
        .fillStyle(color, 0.038 + 0.02 * charge)
        .fillEllipse(0, -size * 0.45, size * (1.43 - k * 0.18), size * (1.29 - k * 0.14));
    }
    for (let k = 0; k < 27; k++) {
      const u = (k * 0.387 + t * (0.00019 + 0.00007 * (k % 4))) % 1;
      const px = x + size * (0.48 * Math.cos(k * 3.3) + 0.06 * Math.sin(u * 8 + k));
      const py = y - size * u;
      const s = k % 3 === 0 ? 3 : 2;
      sparks
        .fillStyle(k % 5 ? color : 0xfff7a2, Math.sin(u * Math.PI) * 0.88)
        .fillRect(Math.round(px), Math.round(py), s, s);
    }
    if (charge > 0) {
      const m = mouth(fig, i);
      for (let k = 4; k >= 1; k--)
        sparks
          .fillStyle(k === 1 ? 0xffff95 : 0xff5206, k === 1 ? 0.94 : 0.18)
          .fillCircle(m.x, m.y, k * (1.5 + charge * 4));
      for (let k = 0; k < 10; k++) {
        const a = k * 2.4 + t * 0.006,
          d = 35 * ((k * 0.54 + t * 0.001) % 1);
        sparks
          .fillStyle(0xffbc55, charge)
          .fillRect(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, 3, 3);
      }
    }
  }

  update(ms: number, encounter: Encounter, hero: Point) {
    if (!this.reduced) this.time += ms;
    this.fire.update(ms, encounter.battle);
    const preparations = encounter.battle.breaths;
    this.figures.forEach((fig, i) => {
      const { body, shadow, label, bar, x, y, size } = fig;
      const { hp, maxHp } = encounter.battle.targets[i];
      const wind = preparations.find((b) => b.source === i);
      const charge = wind ? 1 - wind.remaining / wind.duration : 0;
      fig.shake = Math.max(0, fig.shake - ms);
      fig.roar = Math.max(0, fig.roar - ms);
      const idle = Math.sin(this.time / 510 + i * 1.64);
      const recoil = this.reduced ? 0 : Math.sin(fig.shake / 33) * fig.shake * 0.043;
      const surge = this.reduced ? 0 : Math.sin((Math.PI * fig.roar) / 480);
      fig.alive = hp > 0;
      const width = hp ? size : size * 0.72;
      if (hp && !wind && !fig.roar) body.setFlipX(hero.x < x);
      const side = body.flipX ? -1 : 1;
      const behind =
        hero.y < y && hero.y > y - (hp ? size : size * 0.4) && Math.abs(hero.x - x) < width * 0.45;
      const frame = i + (hp ? 0 : 2);
      if (Number(body.frame.name) !== frame) body.setFrame(frame);
      body
        .setDisplaySize(width, width)
        .setPosition(
          x + (hp ? recoil + side * surge * 5 : 0),
          y + (hp ? 11 + idle * 2 - charge * 4 : 14),
        )
        .setRotation(hp ? side * (idle * 0.011 + surge * 0.04 - charge * 0.04) : 0)
        .setAlpha(behind ? 0.48 : fig.shake > 120 ? 0.72 : 1);
      shadow.setDisplaySize(width * 0.93, width * 0.23);
      this.illuminate(fig, i, charge);
      const baseY = y - (hp ? size : size * 0.33) - 4;
      const title = hp
        ? (i ? 'Dragón magno' : 'Dragón') + '  ·  ' + hp
        : this.looted(i)
          ? 'Invocar'
          : 'Abrir botín';
      if (label.text !== title) label.setText(title);
      label.setPosition(x, baseY - 5).setVisible(!behind);
      bar.clear();
      if (!behind && hp) {
        const w = i ? 146 : 116;
        bar.fillStyle(0x0c0912).fillRect(x - w / 2 - 3, baseY - 4, w + 6, 12);
        bar.fillStyle(i ? 0xffb552 : 0x7ae4aa).fillRect(x - w / 2 - 1, baseY - 2, w + 2, 8);
        bar.fillStyle(0x391021).fillRect(x - w / 2, baseY - 1, w, 6);
        const fill = Math.ceil((w * hp) / maxHp);
        bar.fillStyle(0xc41a23).fillRect(x - w / 2, baseY - 1, fill, 6);
        bar.fillStyle(0xff6553).fillRect(x - w / 2, baseY - 1, fill, 3);
      } else if (!hp && !behind) {
        bar
          .fillStyle(0x180e0d, 0.91)
          .fillRoundedRect(
            x - label.width / 2 - 7,
            baseY - label.height - 8,
            label.width + 14,
            label.height + 7,
            4,
          )
          .lineStyle(1, 0xffbd52)
          .strokeRoundedRect(
            x - label.width / 2 - 7,
            baseY - label.height - 8,
            label.width + 14,
            label.height + 7,
            4,
          );
      }
    });
  }
}
