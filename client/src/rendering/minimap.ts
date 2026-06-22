export interface MinimapSnapshot {
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly number[];
  readonly tileIsSolid: (tileId: number) => boolean;
  readonly player: { x: number; y: number; color: string } | null;
  readonly npcs: readonly { x: number; y: number; color: string }[];
  readonly creatures: readonly { x: number; y: number; color: string }[];
  readonly doors: readonly { x: number; y: number; unlocked: boolean }[];
}

export class MinimapRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('MinimapRenderer: could not acquire 2D context');
    }
    this.ctx = ctx;
  }

  public drawBaseLayer(snapshot: MinimapSnapshot): void {
    const { ctx, canvas } = this;
    const cellW = canvas.width / snapshot.width;
    const cellH = canvas.height / snapshot.height;
    ctx.fillStyle = '#0a0d12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = 0; y < snapshot.height; y++) {
      for (let x = 0; x < snapshot.width; x++) {
        const tileId = snapshot.tiles[y * snapshot.width + x];
        if (snapshot.tileIsSolid(tileId)) {
          ctx.fillStyle = '#1a1a2e';
          ctx.fillRect(x * cellW, y * cellH, cellW, cellH);
        } else if (tileId === 2) {
          ctx.fillStyle = '#1a3a1a';
          ctx.fillRect(x * cellW, y * cellH, cellW, cellH);
        } else {
          ctx.fillStyle = '#2a2a3e';
          ctx.fillRect(x * cellW, y * cellH, cellW, cellH);
        }
      }
    }
  }

  public draw(snapshot: MinimapSnapshot): void {
    this.drawBaseLayer(snapshot);
    const { ctx, canvas } = this;
    const cellW = canvas.width / snapshot.width;
    const cellH = canvas.height / snapshot.height;

    for (const door of snapshot.doors) {
      ctx.fillStyle = door.unlocked ? '#d29922' : '#ffd700';
      ctx.fillRect(
        door.x * cellW - 1,
        door.y * cellH - 1,
        Math.max(3, cellW + 2),
        Math.max(3, cellH + 2),
      );
    }

    for (const npc of snapshot.npcs) {
      ctx.fillStyle = npc.color;
      ctx.fillRect(npc.x * cellW - 1, npc.y * cellH - 1, 3, 3);
    }

    for (const creature of snapshot.creatures) {
      ctx.fillStyle = creature.color;
      ctx.fillRect(creature.x * cellW - 1, creature.y * cellH - 1, 3, 3);
    }

    if (snapshot.player) {
      const px = snapshot.player.x * cellW + cellW / 2;
      const py = snapshot.player.y * cellH + cellH / 2;
      ctx.fillStyle = snapshot.player.color;
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
}
