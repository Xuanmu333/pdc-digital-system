export type Position = { x: number; y: number };

/** Round only the corners of an orthogonal polyline. */
function renderPath(points: Position[], radius: number, crossings: (Position & { room: number })[]) {
  const bridges: string[] = [];
  points = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
  points = points.filter((b, i) => {
    const a = points[i - 1], c = points[i + 1];
    return !a || !c || !((a.x === b.x && b.x === c.x && (b.y - a.y) * (c.y - b.y) > 0) || (a.y === b.y && b.y === c.y && (b.x - a.x) * (c.x - b.x) > 0));
  });
  const line = (point: Position, from: Position) => {
    if (point.x !== from.x) return `H${point.x}`;
    const dy = Math.sign(point.y - from.y);
    const hits = crossings.filter(p => p.x === from.x && dy * (p.y - from.y) > 0 && dy * (point.y - p.y) > 0).sort((a,b) => dy * (a.y - b.y));
    let result = '';
    hits.forEach((p,i) => {
      const r = Math.min(6, p.room, Math.abs(p.y - from.y) - 2, Math.abs(point.y - p.y) - 2, i ? Math.abs(p.y - hits[i-1].y) / 2 - 1 : 6, i + 1 < hits.length ? Math.abs(p.y - hits[i+1].y) / 2 - 1 : 6);
      if (r < 3) return;
      const arc = `A${r},${r} 0 0 ${dy > 0 ? 1 : 0} ${p.x},${p.y + dy*r}`;
      result += `V${p.y - dy*r}${arc}`;
      bridges.push(`M${p.x},${p.y - dy*r}${arc}`);
    });
    return result + `V${point.y}`;
  };
  let path = `M${points[0].x},${points[0].y}`, cursor = points[0];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const before = Math.hypot(b.x - a.x, b.y - a.y), after = Math.hypot(c.x - b.x, c.y - b.y);
    if (!before || !after) continue;
    const r = Math.min(radius, before / 2, after / 2);
    const entry = { x: b.x - (b.x - a.x) / before * r, y: b.y - (b.y - a.y) / before * r };
    const exit = { x: b.x + (c.x - b.x) / after * r, y: b.y + (c.y - b.y) / after * r };
    path += `${line(entry, cursor)}Q${b.x},${b.y} ${exit.x},${exit.y}`; cursor = exit;
  }
  return { path: path + line(points.at(-1)!, cursor), bridges };
}

export function roundedPath(points: Position[], radius = 9): string {
  return renderPath(points, radius, []).path;
}

/** Vertical connections hop across visible horizontal connections, never grid lines or junctions. */
export function bridgedPath(points: Position[], otherRoutes: Position[][]) {
  const crossings = new Map<string, Position & { room: number }>();
  points.slice(1).forEach((b,i) => {
    const a = points[i]; if (a.x !== b.x || a.y === b.y) return;
    for (const route of otherRoutes) route.slice(1).forEach((d,j) => {
      const c = route[j]; if (c.y !== d.y || c.x === d.x) return;
      if (c.y <= Math.min(a.y,b.y) || c.y >= Math.max(a.y,b.y)) return;
      const dx = Math.sign(d.x - c.x);
      const room = Math.min(dx * (a.x - c.x) - (j ? 9 : 0), dx * (d.x - a.x) - (j + 1 < route.length - 1 ? 9 : 0)) - 2;
      if (room < 3) return;
      const key = `${a.x},${c.y}`, old = crossings.get(key);
      crossings.set(key, { x:a.x, y:c.y, room:Math.min(room,old?.room ?? room) });
    });
  });
  return renderPath(points, 9, [...crossings.values()]);
}

/** Keep long vertical runs clear of intermediate milestone dots. */
export function connectionRoute(a: Position, b: Position, obstacles: Position[] = []): Position[] {
  if (a.y === b.y) return [a, b];
  const dx = Math.sign(b.x - a.x) || 1, dy = Math.sign(b.y - a.y) || 1;
  if (Math.abs(b.y - a.y) >= 30 && Math.abs(b.y - a.y) < 80) {
    const channel = (a.y + b.y) / 2;
    return [{ x: a.x, y: a.y + dy * 9 }, { x: a.x, y: channel }, { x: b.x, y: channel }, { x: b.x, y: b.y - dy * 12 }];
  }
  if (Math.abs(b.y - a.y) < 60) {
    const channel = Math.max(a.y, b.y) + 46;
    return [{ x: a.x, y: a.y + 9 }, { x: a.x, y: channel }, { x: b.x, y: channel }, { x: b.x, y: b.y + 12 }];
  }
  const start = { x: a.x, y: a.y + dy * 9 }, end = { x: b.x, y: b.y - dy * 12 };
  const channel = b.y - dy * 54;
  const blocked = (rail: number) => obstacles.some(p => Math.abs(p.x - rail) < 14 && dy * (p.y - a.y) > 15 && dy * (channel - p.y) > -14);
  if (!blocked(a.x)) return [start, { x: a.x, y: channel }, { x: b.x, y: channel }, end];
  let rail = a.x + dx * 24;
  for (let i = 0; i < 20 && blocked(rail); i++) rail += dx * 18;
  return [start, { x: a.x, y: a.y + dy * 42 }, { x: rail, y: a.y + dy * 42 }, { x: rail, y: channel }, { x: b.x, y: channel }, end];
}

export function arrowPath(a: Position, b: Position, obstacles: Position[] = []): string {
  return roundedPath(connectionRoute(a, b, obstacles));
}

/** POR remains on the timeline; CWV is lifted above it at its actual date. */
export function gapRoute(por: Position, actualX: number, lift = 32): Position[] {
  const rail = por.y - lift - 14;
  return [
    { x: por.x, y: por.y - 8 },
    { x: por.x, y: rail },
    { x: actualX, y: rail },
    { x: actualX, y: por.y - lift - 7 },
  ];
}
