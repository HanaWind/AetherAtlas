import type { Item, P } from "./world";
export const frontage: NonNullable<Item["frontage"]> = {
  side: "双侧",
  spacing: 17,
  setback: 4,
};
export const defaultLot = { front: 12, depth: 10, angle: 0 };

type Lot = Item & { footprint: typeof defaultLot };
const cache = new WeakMap<Item, Lot[]>();
export function row(road: Item): Lot[] {
  const option = road.frontage || frontage,
    pts = road.points;
  if (
    road.grade ||
    road.kind !== "道路" ||
    !road.map ||
    !pts ||
    option.side === "关闭"
  )
    return [];
  const cached = cache.get(road);
  if (cached) return cached;
  const lots: Lot[] = [],
    skip = new Set(road.omitted);
  let along = 0,
    at = 20,
    index = 0;
  const total = pts.reduce(
    (n, [x, y], i) =>
      i ? n + Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]) : 0,
    0,
  );
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i - 1],
      [u, v] = pts[i],
      len = Math.hypot(u - x, v - y);
    if (!len) continue;
    const dx = (u - x) / len,
      dy = (v - y) / len;
    for (
      ;
      at <= along + len && at + 7 < total && index < 1024;
      at += option.spacing, index++
    ) {
      for (const sign of [-1, 1]) {
        const key = index * 2 + (sign > 0 ? 1 : 0);
        if (skip.has(key) || option.side === (sign > 0 ? "左侧" : "右侧"))
          continue;
        const t = Math.sin(
          index * 17 * 7 + 98 + pts[0][0] + pts[0][1] * 3 + sign,
        );
        if (t < -0.84 && !road.frontage) continue;
        const depth = Math.round(10 + 4 * t),
          offset = sign * ((road.width || 3) / 2 + option.setback + depth / 2);
        const cx = x + (at - along) * dx - offset * dy,
          cy = y + (at - along) * dy + offset * dx;
        if (cx < 0 || cy < 0 || cx >= 1600 || cy >= 900) continue;
        lots.push({
          id: "lot/" + road.id + "/" + key,
          kind: "建筑",
          map: road.map,
          parent: road.map,
          name: road.name + " " + (key + 1) + " 号",
          x: cx,
          y: cy,
          color: "#d8c7af",
          subtype: "民居",
          entity_id: "",
          notes: "",
          footprint: {
            front: 12,
            depth,
            angle: (Math.atan2(dy, dx) * 180) / Math.PI,
          },
        });
      }
    }
    along += len;
  }
  cache.set(road, lots);
  return lots;
}
// Oriented rectangles for roofs and segments. Broad phase bins are in city units.
function box(x: number, y: number, width: number, height: number, a: number) {
  const c = Math.cos(a),
    s = Math.sin(a),
    w = width / 2,
    h = height / 2;
  return {
    x,
    y,
    c,
    s,
    w,
    h,
    rx: Math.abs(c) * w + Math.abs(s) * h,
    ry: Math.abs(s) * w + Math.abs(c) * h,
  };
}
type Box = ReturnType<typeof box>;
function roofBox(o: Item) {
  const { front, depth, angle } = o.footprint!;
  return box(o.x, o.y, front, depth, (angle * Math.PI) / 180);
}
function separated(a: Box, b: Box) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    c = Math.abs(a.c * b.c + a.s * b.s),
    s = Math.abs(a.c * b.s - a.s * b.c);
  return (
    Math.abs(dx * a.c + dy * a.s) >= a.w + c * b.w + s * b.h - 1e-6 ||
    Math.abs(dy * a.c - dx * a.s) >= a.h + s * b.w + c * b.h - 1e-6
  );
}
const blocks = new WeakMap<Item, { sources: Item[]; result: Item[] }>();
export function homes(items: Item[]) {
  const sources = items.filter(
    (o) => o.kind === "建筑" || o.kind === "道路" || o.kind === "河流",
  );
  if (!sources.length) return [];
  const cached = blocks.get(sources[0]);
  if (
    cached &&
    cached.sources.length === sources.length &&
    sources.every((v, i) => v === cached.sources[i])
  )
    return cached.result;
  const bins = new Map<number, Box[]>();
  function occupy(b: Box, check = false) {
    const x0 = Math.max(0, Math.floor((b.x - b.rx) / 40)),
      x1 = Math.min(40, Math.floor((b.x + b.rx) / 40));
    const y0 = Math.max(0, Math.floor((b.y - b.ry) / 40)),
      y1 = Math.min(22, Math.floor((b.y + b.ry) / 40));
    if (check)
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          for (const other of bins.get(y * 41 + x) || [])
            if (!separated(b, other) && !separated(other, b)) return false;
        }
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = y * 41 + x;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key)!.push(b);
      }
    return true;
  }
  const manual = sources.filter((o) => o.footprint),
    result: Item[] = [];
  for (const o of sources) {
    if (o.grade === -1) continue;
    if (o.kind === "建筑") {
      occupy(o.footprint ? roofBox(o) : box(o.x, o.y, 22, 22, 0));
      continue;
    }
    const pts = o.points || [];
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1],
        [u, v] = pts[i];
      occupy(
        box(
          (x + u) / 2,
          (y + v) / 2,
          Math.hypot(u - x, v - y) + (o.width || 3),
          o.width || 3,
          Math.atan2(v - y, u - x),
        ),
      );
    }
  }
  for (const o of sources)
    for (const lot of row(o)) {
      const b = roofBox(lot);
      if (
        b.x - b.rx >= 0 &&
        b.x + b.rx <= 1600 &&
        b.y - b.ry >= 0 &&
        b.y + b.ry <= 900 &&
        occupy(b, true)
      )
        result.push(lot);
    }
  result.push(...manual);
  blocks.set(sources[0], { sources, result });
  return result;
}
export function containsHouse(o: Item, x: number, y: number) {
  if (!o.footprint) return false;
  const { front, depth, angle } = o.footprint,
    a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return (
    Math.abs((x - o.x) * c + (y - o.y) * s) <= front / 2 &&
    Math.abs((y - o.y) * c - (x - o.x) * s) <= depth / 2
  );
}
// Promote only the edited lot. Suppress its procedural slot in the same undo step.
export function changeLot(items: Item[], o: Item, change?: Partial<Item>) {
  if (items.some((p) => p.id === o.id))
    return change
      ? items.map((p) => (p.id === o.id ? { ...p, ...change } : p))
      : items.filter((p) => p.id !== o.id);
  const split = o.id.lastIndexOf("/"),
    source = o.id.slice(4, split),
    slot = Number(o.id.slice(split + 1));
  const road = items.find(
    (p) => p.id === source && p.map === o.map && p.kind === "道路",
  );
  if (!road || !row(road).some((p) => p.id === o.id)) return items;
  const next = items.map((p) =>
    p === road ? { ...p, omitted: [...(p.omitted || []), slot] } : p,
  );
  if (change) next.push({ ...o, ...change });
  return next;
}
export function rectangle(a: P, b: P) {
  const front = Math.min(120, Math.max(2, Math.abs(b[0] - a[0]))),
    depth = Math.min(120, Math.max(2, Math.abs(b[1] - a[1])));
  return {
    x: a[0] + ((b[0] < a[0] ? -1 : 1) * front) / 2,
    y: a[1] + ((b[1] < a[1] ? -1 : 1) * depth) / 2,
    footprint: { front, depth, angle: 0 },
  };
}

export function corner(o: Item, [x, y]: P, z: number): P | undefined {
  if (!o.footprint) return;
  const { front, depth, angle } = o.footprint,
    a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  if (Math.min(front, depth) * z < 17) return;
  for (const i of [-front / 2, front / 2])
    for (const j of [-depth / 2, depth / 2]) {
      const dx = i * c - j * s,
        dy = i * s + j * c;
      if (Math.hypot(x - o.x - dx, y - o.y - dy) * z <= 6)
        return [o.x - dx, o.y - dy];
    }
}
export function resize(o: Item, anchor: P, [x, y]: P) {
  const angle = o.footprint!.angle,
    a = (angle * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  const dx = x - anchor[0],
    dy = y - anchor[1],
    r = rectangle([0, 0], [dx * c + dy * s, dy * c - dx * s]);
  return {
    x: anchor[0] + r.x * c - r.y * s,
    y: anchor[1] + r.x * s + r.y * c,
    footprint: { ...r.footprint, angle },
  };
}
