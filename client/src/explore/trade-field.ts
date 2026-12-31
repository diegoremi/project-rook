import type Phaser from 'phaser';
import { tileToPixelX, tileToPixelY } from '../game/movement/TileMath';
import { surface } from './havenreach';
import type { Tile } from './motion';
import { toolFrames } from './trade-icons';
import { TradePanel, type TradeControls } from './trade-panel';
import { charges, sites, type Site, type TradeView } from './trades';

const size = surface.map.tilewidth;
const frame = {
  ore: toolFrames.pickaxe,
  bench: toolFrames.kit,
  fish: toolFrames.rod,
  fire: toolFrames.pot,
};

// The two riverbank tiles have foreground pebbles. Float the lures one tile
// farther out over open water, preserving the original shore interaction.
function markerTile(site: Site) {
  return site.id.startsWith('river') ? { x: site.tile.x - 1, y: site.tile.y } : site.tile;
}

// Cache the static outlines once per game. Phaser can cull sprites outside
// the camera instead of replaying every vein and ripple path on every frame.
function decal(scene: Phaser.Scene, key: string, paint: (g: Phaser.GameObjects.Graphics) => void) {
  if (!scene.textures.exists(key)) {
    const g = scene.add.graphics().translateCanvas(size / 2, size / 2);
    paint(g);
    g.generateTexture(key, size, size);
    g.destroy();
  }
  return key;
}

function paintResource(treasure: Phaser.GameObjects.Graphics, site: Site) {
  if (site.kind === 'ore') {
    const iron = site.ore === 'iron';
    const vein = [-11, -4, -7, 3, 0, 7, 6, 3, 12, 4];
    for (const [width, color] of [
      [5, 0x361a19],
      [3, iron ? 0x92b7d7 : 0xde5021],
      [1, iron ? 0xe0fbff : 0xffc54c],
    ]) {
      treasure.lineStyle(width, color).beginPath().moveTo(vein[0], vein[1]);
      for (let i = 2; i < vein.length; i += 2) treasure.lineTo(vein[i], vein[i + 1]);
      treasure.strokePath();
    }
    for (const [dx, dy] of [
      [-7, 2],
      [1, 7],
      [9, 3],
    ]) {
      treasure
        .fillStyle(iron ? 0xe2faff : 0xffef90)
        .fillRect(dx - 2, dy, 5, 1)
        .fillRect(dx, dy - 2, 1, 5);
    }
  }
  if (site.kind === 'fish') {
    treasure.lineStyle(1, 0xb7fbff, 0.85).strokeEllipse(0, 4, 27, 9).strokeEllipse(0, 4, 16, 5);
    treasure.fillStyle(0xe9ffff).fillRect(-11, 1, 2, 2).fillRect(11, 5, 3, 1);
  }
}

function drawMarker(scene: Phaser.Scene, site: Site) {
  const tile = markerTile(site);
  const x = tileToPixelX(tile.x, size);
  const y = tileToPixelY(tile.y, size);
  const depth = y + size / 2;
  const fishing = site.kind === 'fish';
  const top = y - (fishing ? 4 : 6);
  const treasure =
    site.kind === 'ore' || fishing
      ? scene.add
          .image(
            x,
            y,
            decal(scene, 'resource-' + (site.ore ?? 'fish'), (g) => paintResource(g, site)),
          )
          .setDepth(depth)
      : undefined;
  const rim = decal(scene, fishing ? 'trade-blue' : 'trade-gold', (g) => {
    g.fillStyle(0x16121b).fillCircle(0, 0, 12);
    g.lineStyle(1.5, fishing ? 0x87e6ec : 0xffd178).strokeCircle(0, 0, 10.5);
  });
  const ring = scene.add.image(x, top, rim).setDepth(depth);
  const tool = scene.add
    .image(x, top, 'ground-trades', frame[site.kind])
    .setDisplaySize(18, 18)
    .setDepth(depth);
  return { site, x, y, ring, tool, treasure };
}

type Marker = ReturnType<typeof drawMarker>;

export class TradeField {
  private readonly panel: TradePanel;
  private below = false;
  private markers: Marker[] = [];
  private bobber?: Phaser.GameObjects.Graphics;
  private active?: Marker;
  private view: TradeView = { busy: [], now: Date.now() };
  private received = performance.now();
  private nextChange = Infinity;

  constructor(private readonly controls: TradeControls) {
    this.panel = new TradePanel(controls);
  }

  mount(scene: Phaser.Scene, below: boolean) {
    this.below = below;
    this.markers = sites.filter((s) => s.below === below).map((s) => drawMarker(scene, s));
    this.bobber = scene.add.graphics().setVisible(false);
    this.refresh();
  }

  unmount() {
    this.close();
    this.markers = [];
    this.bobber = this.active = undefined; // Owned and destroyed by the scene.
    this.nextChange = Infinity;
  }

  pick(tile: Tile) {
    const match = (p: Tile) => tile.x === p.x && tile.y === p.y;
    return this.markers.find(({ site }) => match(site.tile) || match(markerTile(site)))?.site;
  }

  get visible() {
    return this.panel.visible;
  }
  open(site?: Site) {
    this.panel.open(this.below, site);
  }
  close() {
    this.panel.close();
  }
  say(text: string) {
    this.panel.say(text);
  }

  sync(view: TradeView, message?: string) {
    this.received = performance.now();
    this.view = view;
    this.appearance();
    this.panel.sync(view, message);
  }

  refresh() {
    this.appearance();
    this.panel.refresh();
  }

  // Refresh only on state changes or the next ore respawn. A countdown does
  // not need a server tick or a new set of Phaser objects for each frame.
  private appearance() {
    const { job, busy } = this.view;
    const loot = this.controls.loot();
    const now = this.view.now + performance.now() - this.received;
    this.nextChange = Infinity;
    this.active = undefined;
    this.bobber?.setVisible(false);
    for (const marker of this.markers) {
      const { site, ring, tool, treasure } = marker;
      const empty = site.kind === 'ore' && charges(loot, site, now) === 0;
      if (empty) this.nextChange = Math.min(this.nextChange, loot.veins[site.id].until);
      const own = site.id === job?.site;
      const alpha = empty || busy.includes(site.id) ? 0.44 : 1;
      ring.setVisible(!own || site.kind === 'ore').setAlpha(alpha);
      tool
        .setVisible(!own || site.kind === 'ore')
        .setAlpha(alpha)
        .setDisplaySize(own ? 22 : 18, own ? 22 : 18)
        .setAngle(0);
      treasure?.setVisible(!empty);
      if (own) this.active = marker;
    }
    if (this.active?.site.kind !== 'fish') return;
    const { x, y } = this.active;
    const bobber = this.bobber!.clear()
      .setVisible(true)
      .setPosition(x, y)
      .setDepth(y + size / 2 + 1);
    const bite = job?.phase === 'bite';
    bobber.lineStyle(2, bite ? 0xffdf78 : 0xdfffff, 0.85).strokeEllipse(0, 3, 24, 8);
    bobber.fillStyle(0x281524).fillRect(-5, -7, 10, 11).fillRect(-2, -15, 4, 10);
    bobber.fillStyle(0xff5030).fillRect(-1, -14, 2, 9).fillRect(-4, -6, 8, 5);
    bobber.fillStyle(0xffffdc).fillRect(-4, -1, 8, 4);
    if (bite) {
      bobber.fillStyle(0x160d19).fillRect(-5, -37, 10, 21);
      bobber.fillStyle(0xffdf78).fillRect(-3, -35, 6, 10).fillRect(-2, -22, 4, 4);
    }
  }

  render(time: number) {
    if (time - this.received + this.view.now >= this.nextChange) this.refresh();
    this.panel.update(time);
    if (!this.active || this.controls.reduced) return;
    const { site, tool, y } = this.active;
    if (site.kind === 'ore') tool.setAngle(15 + Math.sin(time / 105) * 43);
    else if (this.bobber) {
      const bite = this.view.job?.phase === 'bite';
      this.bobber.y = y + (bite ? 6 + Math.sin(time / 60) * 2 : Math.sin(time / 225) * 2);
    }
  }

  dispose() {
    this.unmount();
    this.panel.dispose();
  }
}
