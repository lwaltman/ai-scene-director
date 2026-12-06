// Small geometry helpers for the game's hand-rolled collision. Rooms are
// paintings, so "where can you stand" is an outline drawn over the floor
// plus a few blocked shapes, tested directly.

/** A flat list of x, y pairs. */
export type Polygon = number[];
export type Rect = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };

export function pointInPolygon(x: number, y: number, polygon: Polygon) {
  let inside = false;
  const count = polygon.length / 2;
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const xi = polygon[i * 2];
    const yi = polygon[i * 2 + 1];
    const xj = polygon[j * 2];
    const yj = polygon[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const inRect = (x: number, y: number, rect: Rect, grow = 0) =>
  x >= rect.x - grow && x <= rect.x + rect.w + grow && y >= rect.y - grow && y <= rect.y + rect.h + grow;

/** Inside an ellipse centred on (cx, cy). Feet-level footprints are ellipses. */
export const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** An ellipse as an outline, for round rooms. */
export function ellipsePolygon(cx: number, cy: number, rx: number, ry: number, steps = 28): Polygon {
  const points: number[] = [];
  for (let step = 0; step < steps; step += 1) {
    const angle = (step / steps) * Math.PI * 2;
    points.push(Math.round(cx + Math.cos(angle) * rx), Math.round(cy + Math.sin(angle) * ry));
  }
  return points;
}
