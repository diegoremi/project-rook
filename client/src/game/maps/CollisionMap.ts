/**
 * Collision map for the vertical slice.
 *
 * A collision map is a boolean matrix of the same size as the world
 * where `true` means the tile blocks movement. We keep it as a
 * dedicated structure (not derived from the tile GID) because future
 * "passable but visually occupied" tiles (e.g. signs, NPCs) need to be
 * expressible without entangling rendering and logic.
 *
 * The map is also a `ReadonlyArray<ReadonlyArray<boolean>>` so consumers
 * cannot mutate it by accident.
 */

export type CollisionGrid = ReadonlyArray<ReadonlyArray<boolean>>;

export class CollisionMap {
  private readonly width: number;
  private readonly height: number;
  private readonly grid: CollisionGrid;

  constructor(grid: CollisionGrid) {
    if (grid.length === 0) {
      throw new Error('CollisionMap requires at least one row');
    }
    this.width = grid[0]!.length;
    this.height = grid.length;
    for (const row of grid) {
      if (row.length !== this.width) {
        throw new Error('CollisionMap rows must all have the same length');
      }
    }
    this.grid = grid;
  }

  public getWidth(): number {
    return this.width;
  }

  public getHeight(): number {
    return this.height;
  }

  public isInBounds(tileX: number, tileY: number): boolean {
    return tileX >= 0 && tileX < this.width && tileY >= 0 && tileY < this.height;
  }

  public isBlocked(tileX: number, tileY: number): boolean {
    if (!this.isInBounds(tileX, tileY)) {
      return true;
    }
    return this.grid[tileY]![tileX]!;
  }

  public canStandAt(tileX: number, tileY: number): boolean {
    return this.isInBounds(tileX, tileY) && !this.isBlocked(tileX, tileY);
  }

  public static empty(width: number, height: number): CollisionMap {
    const grid: boolean[][] = [];
    for (let y = 0; y < height; y++) {
      const row: boolean[] = [];
      for (let x = 0; x < width; x++) {
        row.push(false);
      }
      grid.push(row);
    }
    return new CollisionMap(grid);
  }
}
