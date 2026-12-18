import type { Item, P } from "./world";
const distance = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const eps = 1e-5;
type Segment = { road: Item; a: P; b: P; index: number };
type Contact = { road: Item; index: number; t: number };
export type Junction = { p: P; contacts: Contact[] };
export function project(p: P, a: P, b: P) {
  const x = b[0] - a[0],
    y = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)),
  );
  const q: P = [a[0] + x * t, a[1] + y * t];
  return { t, q, dist: distance(q, p) };
}
export function nearestEdge(road: Item, p: P) {
  const pts = road.points!;
  let best = { dist: Infinity, index: -1, q: p, t: 0 };
  for (let i = 1; i < pts.length; i++) {
    const match = project(p, pts[i - 1], pts[i]);
    if (match.dist < best.dist) best = { ...match, index: i - 1 };
  }
  return best;
}
function segments(road: Item) {
  const pts = road.points || [];
  return pts
    .slice(1)
    .map((b, index) => ({ road, a: pts[index], b, index }))
    .filter((s) => distance(s.a, s.b) > eps);
}
export function connections(road: Item, items: Item[]) {
  const own = segments(road),
    nodes = new Map<string, Junction>();
  const endpoints = [road.points![0], road.points!.at(-1)!];
  const rivers: P[] = [];
  function attach(s: Segment, d: Segment, p: P) {
    if (d.road.kind === "河流") {
      if (!rivers.some((q) => distance(p, q) < eps)) rivers.push(p);
      return;
    }
    const end = (o: Item) =>
      distance(p, o.points![0]) < eps || distance(p, o.points!.at(-1)!) < eps;
    if (
      (s.road.grade || 0) !== (d.road.grade || 0) &&
      !(end(s.road) && end(d.road))
    )
      return;
    const key = p.map((n) => Math.round(n / eps)).join("/");
    const node = nodes.get(key) || { p, contacts: [] as Contact[] };
    for (const seg of [s, d]) {
      const t = project(p, seg.a, seg.b).t;
      if (
        !node.contacts.some(
          (c) =>
            c.road.id === seg.road.id &&
            Math.abs(c.index + c.t - seg.index - t) < eps,
        )
      )
        node.contacts.push({ road: seg.road, index: seg.index, t });
    }
    nodes.set(key, node);
  }
  for (const other of items) {
    if (
      other.map !== road.map ||
      other.id === road.id ||
      !["道路", "河流"].includes(other.kind)
    )
      continue;
    for (const d of segments(other))
      for (const s of own) {
        const { a, b } = s,
          c = d.a,
          e = d.b;
        if (
          Math.max(a[0], b[0]) + eps < Math.min(c[0], e[0]) ||
          Math.min(a[0], b[0]) - eps > Math.max(c[0], e[0]) ||
          Math.max(a[1], b[1]) + eps < Math.min(c[1], e[1]) ||
          Math.min(a[1], b[1]) - eps > Math.max(c[1], e[1])
        )
          continue;
        const dx = b[0] - a[0],
          dy = b[1] - a[1],
          u = e[0] - c[0],
          v = e[1] - c[1],
          det = dx * v - dy * u;
        if (Math.abs(det) < 1e-9) {
          for (const p of [a, b, c, e])
            if (project(p, a, b).dist < eps && project(p, c, e).dist < eps)
              attach(s, d, p);
          continue;
        }
        const t = ((c[0] - a[0]) * v - (c[1] - a[1]) * u) / det;
        const k = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / det;
        if (t >= -1e-8 && t <= 1 + 1e-8 && k >= -1e-8 && k <= 1 + 1e-8)
          attach(s, d, [a[0] + t * dx, a[1] + t * dy]);
      }
  }
  const junctions = [...nodes.values()];
  return {
    junctions,
    rivers,
    open:
      distance(...(endpoints as [P, P])) < eps
        ? []
        : endpoints.filter(
            (p) => !junctions.some((n) => distance(n.p, p) < eps),
          ),
  };
}
export function moveJunction(items: Item[], node: Junction, p: P) {
  if (node.contacts.some((c) => c.road.locked)) return items;
  const changed = new Map<string, Item>();
  for (const { road, index, t } of [...node.contacts].sort(
    (a, b) => b.index - a.index || b.t - a.t,
  )) {
    const points = [...(changed.get(road.id) ?? road).points!];
    if (t < eps) points[index] = p;
    else if (t > 1 - eps) points[index + 1] = p;
    else points.splice(index + 1, 0, p);
    if (points.some((q, i) => i > 0 && distance(q, points[i - 1]) < eps))
      return items;
    changed.set(road.id, {
      ...road,
      points,
      x: points[0][0],
      y: points[0][1],
      generated: false,
    });
  }
  return items.map((o) => changed.get(o.id) || o);
}
export function editVertex(
  road: Item,
  p: P,
  action: "insert" | "remove",
  radius: number,
) {
  const points = [...road.points!];
  const edge = nearestEdge(road, p);
  if (edge.dist > radius || road.locked) return;
  if (action === "insert") {
    if (edge.t <= eps || edge.t >= 1 - eps) return;
    points.splice(edge.index + 1, 0, edge.q);
  } else {
    const i = points.findIndex((q) => distance(q, p) <= radius);
    if (i < 0 || points.length <= 2) return;
    const nearest = points.reduce(
      (j, q, k) => (distance(q, p) < distance(points[j], p) ? k : j),
      i,
    );
    points.splice(nearest, 1);
  }
  return { points, x: points[0][0], y: points[0][1], generated: false };
}
