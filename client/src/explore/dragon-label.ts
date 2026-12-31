type View = { width: number; height: number; scrollX: number; scrollY: number; zoom: number };
type Panel = { left: number; top: number; right: number; bottom: number };

// HUD bounds are in CSS pixels. The unrotated camera zooms around its center.
// Use the current, clamped scroll after centerOn, before Phaser updates worldView.
export function placeDragonLabel(
  camera: View,
  panels: readonly Panel[],
  dragon: { x: number; y: number; size: number },
  width: number,
  aboveBar: number,
) {
  const { width: vw, height: vh, scrollX, scrollY, zoom } = camera;
  const x = (dragon.x - scrollX - vw / 2) * zoom + vw / 2;
  const feet = (dragon.y - scrollY - vh / 2) * zoom + vh / 2;
  const base = dragon.y - dragon.size - 12;
  const y = feet + (base - dragon.y) * zoom;
  const radius = (dragon.size * zoom) / 2;
  // Never pin a label to the edge for a dragon outside the playfield.
  if (x + radius <= 0 || x - radius >= vw || feet <= 0 || feet - radius * 2 >= vh) return;

  const gap = 5;
  const side = (width * zoom) / 2 + gap;
  const top = aboveBar * zoom + gap;
  const bottom = 8 * zoom + gap;
  const startX = Math.min(vw - side, Math.max(side, x));
  const startY = Math.min(vh - bottom, Math.max(top, y));
  let best = Infinity;
  let bestX = startX;
  let bestY = startY;
  // The nearest clear position is either the original anchor or a panel edge.
  function consider(cx: number, cy: number) {
    const distance = (cx - x) ** 2 + (cy - y) ** 2;
    if (distance >= best || cy < top || cy > vh - bottom) return;
    for (const p of panels) {
      if (cx > p.left - side && cx < p.right + side && cy > p.top - bottom && cy < p.bottom + top)
        return;
    }
    best = distance;
    bestX = cx;
    bestY = cy;
    return true;
  }

  function tryColumn(cx: number) {
    if (cx < side || cx > vw - side || (cx - x) ** 2 >= best) return;
    if (consider(cx, startY)) return true;
    for (const p of panels) {
      consider(cx, p.top - bottom);
      consider(cx, p.bottom + top);
    }
  }

  if (!tryColumn(startX)) {
    for (const p of panels) {
      tryColumn(p.left - side);
      tryColumn(p.right + side);
    }
  }
  if (best === Infinity) return;
  return { x: dragon.x + (bestX - x) / zoom, y: base + (bestY - y) / zoom };
}
