// The same viewport and preference must produce the same tile size in every zone.
// At 100% the wide view fits both lairs. At 80% it still fits inside 48 × 32 tiles.
export function cameraZoom(width: number, height: number, percent: number) {
  const base = Math.max(width / 1120, height / 800, Math.min(1.125, width / 510, height / 535));
  return (base * percent) / 100;
}

const KEY = 'project-rook.explore.zoom';
export const ZOOM_STEP = 10;
export const MIN_ZOOM = 80;
export const MAX_ZOOM = 120;

export function readZoom() {
  try {
    const value = Number(localStorage.getItem(KEY));
    if (value >= MIN_ZOOM && value <= MAX_ZOOM && value % ZOOM_STEP === 0) return value;
  } catch {
    // Storage is optional. The current session can still zoom.
  }
  return 100;
}

export function saveZoom(percent: number) {
  try {
    localStorage.setItem(KEY, String(percent));
  } catch {
    // Keep the current selection in the HUD when storage is blocked.
  }
}
