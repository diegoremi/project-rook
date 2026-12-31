import Phaser from 'phaser';
import { pixelToTileX, pixelToTileY, tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import { buildWorld, preloadWorld } from './landscape';
import atlasUrl from './art/heroes.png';
import pointerUrl from './art/pointer.svg?no-inline';
import { atlases, map, terrain, spawn } from './havenreach';
import { frameFor } from './frames';
import { Motion } from './motion';
import { Hud } from './hud';

const TILE = map.tilewidth;
const FRAME = 56;
const WIDTH = terrain.getWidth() * TILE;
const HEIGHT = terrain.getHeight() * TILE;
const TOP_CLEARANCE = 120;
const BOTTOM_CLEARANCE = 220;

export class Exploration extends Phaser.Scene {
  private motion = new Motion(spawn, (x, y) => terrain.canStandAt(x, y));
  private hud!: Hud;
  private hero!: Phaser.GameObjects.Image;
  private pointer!: Phaser.GameObjects.Image;
  private shadow!: Phaser.GameObjects.Ellipse;
  private target!: Phaser.GameObjects.Graphics;
  private grid!: Phaser.GameObjects.Graphics;
  private rejectedUntil = 0;
  private reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private reveal!: (x: number, y: number) => void;
  private ready = false;
  private lastFrame = -1;
  private lastOverlay = '';

  public preload(): void {
    preloadWorld(this);
    this.load.spritesheet('heroes', atlasUrl, { frameWidth: FRAME, frameHeight: FRAME });
    this.load.svg('pointer', pointerUrl);
  }

  public create(): void {
    const loading = document.querySelector<HTMLElement>('#loading')!;
    if (
      !['heroes', 'pointer', ...atlases.map((set) => set.name)].every((key) =>
        this.textures.exists(key),
      )
    ) {
      loading.textContent = 'No se pudo cargar el mapa. Recarga la página para reintentar.';
      return;
    }
    this.hud = new Hud(this.motion);
    this.reveal = buildWorld(this);
    this.grid = this.makeGrid().setDepth(HEIGHT + 1);
    this.target = this.add
      .graphics()
      .setDepth(HEIGHT + 2)
      .setVisible(false);
    this.shadow = this.add.ellipse(0, 0, 31, 9, 0x321b10, 0.36);
    this.hero = this.add
      .image(0, 0, 'heroes', 0)
      .setOrigin(0.5, 54 / FRAME)
      .setScale(1.16);
    this.pointer = this.add
      .image(0, 0, 'pointer')
      .setScale(0.87)
      .setDepth(HEIGHT + 3);
    this.cameras.main.setBounds(0, 0, WIDTH, HEIGHT);
    this.fit();
    this.scale.on('resize', this.fit, this);
    this.input.on('pointerdown', this.walkTo, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.fit, this);
      this.input.off('pointerdown', this.walkTo, this);
      this.hud.dispose();
    });
    this.ready = true;
    this.update(0, 0);
    loading.hidden = true;
  }

  private fit(): void {
    const { width, height } = this.scale.gameSize;
    this.cameras.main.setZoom(
      Math.max(
        width / WIDTH,
        height / HEIGHT,
        width / 948,
        height / 675,
        Math.min(1.25, width / 510),
      ),
    );
  }

  private makeGrid(): Phaser.GameObjects.Graphics {
    const grid = this.add.graphics().setVisible(false);
    grid.lineStyle(1, 0x1e180c, 0.34).fillStyle(0x180d20, 0.43);
    for (let x = 0; x < terrain.getWidth(); x++) {
      for (let y = 0; y < terrain.getHeight(); y++) {
        if (terrain.isBlocked(x, y)) grid.fillRect(x * TILE, y * TILE, TILE, TILE);
        else grid.strokeRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
    return grid;
  }

  private walkTo(pointer: Phaser.Input.Pointer): void {
    if (this.hud.paused || pointer.rightButtonDown()) return;
    const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const x = pixelToTileX(point.x, TILE);
    const y = pixelToTileY(point.y, TILE);
    this.hud.stop();
    const accepted = this.motion.goTo(x, y);
    this.rejectedUntil = accepted ? 0 : this.time.now + 380;
    this.target.clear().setPosition(x * TILE, y * TILE);
    this.target.lineStyle(2, accepted ? 0xfff2ac : 0xff7777).strokeRect(2, 2, TILE - 4, TILE - 4);
    if (!accepted) {
      this.target.lineBetween(9, 9, TILE - 9, TILE - 9);
      this.target.lineBetween(9, TILE - 9, TILE - 9, 9);
    }
  }

  public override update(time: number, delta: number): void {
    if (!this.ready || this.hud.paused) return;
    this.motion.update(Math.min(delta, 250));
    const { position, facing, progress, tile, target } = this.motion;
    const x = tileToPixelX(position.x, TILE);
    const y = tileToPixelY(position.y, TILE);
    const frame = frameFor(this.hud.selected, facing, progress);
    if (frame !== this.lastFrame) {
      this.hero.setFrame(frame);
      this.lastFrame = frame;
    }
    this.hero.setFlipX(facing.x < 0).setPosition(x, y - (frame % 3 === 0 ? 0 : 1));
    this.hero.setDepth(y);
    this.shadow.setPosition(x, y - 1).setDepth(y - 0.5);
    this.reveal(x, y);
    this.pointer.setPosition(x, y - 66 + (this.reduced ? 0 : 1.5 * Math.sin(time / 250)));
    this.grid.setVisible(this.hud.grid);
    this.target.setVisible(!!target || time < this.rejectedUntil);
    this.hud.update(tile);
    const camera = this.cameras.main;
    camera.centerOn(x, y - 25);
    // On the world edges the camera stops. Move the HUD clear of the avatar.
    const distanceTop = (y - 55) * camera.zoom;
    const distanceBottom = (HEIGHT - y) * camera.zoom;
    const overlay =
      distanceTop < TOP_CLEARANCE
        ? 'north'
        : distanceBottom < Math.min(BOTTOM_CLEARANCE, camera.height * 0.28)
          ? 'south'
          : '';
    if (this.lastOverlay !== overlay) {
      document.body.dataset.edge = overlay;
      this.lastOverlay = overlay;
    }
  }
}
