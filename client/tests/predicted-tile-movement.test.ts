import { describe, expect, it } from 'vitest';
import { PredictedTileMovement } from '../src/game/movement/predicted-tile-movement';

describe('PredictedTileMovement', () => {
  it('accepts one visual prediction until the server responds', () => {
    const movement = new PredictedTileMovement({ x: 4, y: 8 });

    expect(movement.begin({ x: 5, y: 8 })).toBe(true);
    expect(movement.begin({ x: 6, y: 8 })).toBe(false);
  });

  it('commits a matching authoritative position without correction', () => {
    const movement = new PredictedTileMovement({ x: 4, y: 8 });
    movement.begin({ x: 5, y: 8 });

    expect(movement.confirm({ x: 5, y: 8 })).toEqual({
      kind: 'confirmed',
      position: { x: 5, y: 8 },
    });
    expect(movement.confirmedPosition).toEqual({ x: 5, y: 8 });
  });

  it('requests a visual correction when the server position differs', () => {
    const movement = new PredictedTileMovement({ x: 4, y: 8 });
    movement.begin({ x: 5, y: 8 });

    expect(movement.confirm({ x: 4, y: 9 })).toEqual({
      kind: 'corrected',
      position: { x: 4, y: 9 },
    });
  });

  it('rolls a rejected prediction back to the last confirmed tile', () => {
    const movement = new PredictedTileMovement({ x: 4, y: 8 });
    movement.begin({ x: 5, y: 8 });

    expect(movement.reject()).toEqual({ x: 4, y: 8 });
    expect(movement.begin({ x: 4, y: 7 })).toBe(true);
  });
});
