import type { TilePosition } from '../game/types/GridTypes';

interface Terrain {
  width: number;
  height: number;
  tileAt(x: number, y: number): number;
  solidTiles: ReadonlySet<number>;
}

interface Markers {
  player: { x: number; y: number } | null;
  npcs: Iterable<TilePosition>;
  creatures: Iterable<TilePosition>;
  doors: Iterable<{ x: number; y: number; unlocked: boolean }>;
}

/** The terrain and minimap resolution are fixed for the lifetime of the scene. */
export class MinimapRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly background: HTMLCanvasElement;
  private readonly cellW: number;
  private readonly cellH: number;

  constructor(canvas: HTMLCanvasElement, terrain: Terrain) {
    const background = canvas.ownerDocument.createElement('canvas');
    background.width = canvas.width;
    background.height = canvas.height;
    const base = background.getContext('2d');
    const ctx = canvas.getContext('2d');
    if (!base || !ctx) {
      throw new Error('MinimapRenderer: could not acquire 2D context');
    }
    this.ctx = ctx;
    this.background = background;
    this.cellW = canvas.width / terrain.width;
    this.cellH = canvas.height / terrain.height;

    base.fillStyle = '#0a0d12';
    base.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < terrain.height; y++) {
      for (let x = 0; x < terrain.width; x++) {
        const tile = terrain.tileAt(x, y);
        base.fillStyle = terrain.solidTiles.has(tile)
          ? '#1a1a2e'
          : tile === 2
            ? '#1a3a1a'
            : '#2a2a3e';
        base.fillRect(x * this.cellW, y * this.cellH, this.cellW, this.cellH);
      }
    }
  }

  public draw({ doors, npcs, creatures, player }: Markers): void {
    const { ctx, cellW, cellH } = this;
    ctx.drawImage(this.background, 0, 0);
    for (const door of doors) {
      ctx.fillStyle = door.unlocked ? '#d29922' : '#ffd700';
      ctx.fillRect(
        door.x * cellW - 1,
        door.y * cellH - 1,
        Math.max(3, cellW + 2),
        Math.max(3, cellH + 2),
      );
    }

    this.drawEntities(npcs, '#2ea043');
    this.drawEntities(creatures, '#d29922');

    if (player) {
      const px = player.x * cellW + cellW / 2;
      const py = player.y * cellH + cellH / 2;
      ctx.fillStyle = '#58a6ff';
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  private drawEntities(entities: Iterable<TilePosition>, color: string): void {
    this.ctx.fillStyle = color;
    for (const { tileX, tileY } of entities) {
      this.ctx.fillRect(tileX * this.cellW - 1, tileY * this.cellH - 1, 3, 3);
    }
  }
}
