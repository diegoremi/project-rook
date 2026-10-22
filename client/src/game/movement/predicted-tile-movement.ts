export interface TileCoordinate {
  x: number;
  y: number;
}

export type MovementConfirmation =
  | { kind: 'confirmed'; position: TileCoordinate }
  | { kind: 'corrected'; position: TileCoordinate };

/**
 * Tracks the client-side visual prediction for one server-authoritative tile
 * movement command. The scene owns rendering; this class only owns the
 * reconciliation state so it can be tested without Phaser or SignalR.
 */
export class PredictedTileMovement {
  private confirmed: TileCoordinate;
  private predicted: TileCoordinate | null = null;

  constructor(start: TileCoordinate) {
    this.confirmed = { ...start };
  }

  public get confirmedPosition(): TileCoordinate {
    return { ...this.confirmed };
  }

  public begin(target: TileCoordinate): boolean {
    if (this.predicted !== null) {
      return false;
    }

    this.predicted = { ...target };
    return true;
  }

  public confirm(position: TileCoordinate): MovementConfirmation {
    const matchesPrediction = this.predicted !== null
      && this.predicted.x === position.x
      && this.predicted.y === position.y;

    this.confirmed = { ...position };
    this.predicted = null;

    return {
      kind: matchesPrediction ? 'confirmed' : 'corrected',
      position: { ...position },
    };
  }

  public reject(): TileCoordinate {
    this.predicted = null;
    return this.confirmedPosition;
  }
}
