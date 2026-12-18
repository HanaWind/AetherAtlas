import { inside, make, random, type Item, type P } from "./world.ts";

type Segment = { a: P; b: P; road: Item };
export type Bounds = [number, number, number, number];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (a: P, b: P, t: number): P => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
function distance(p: P, a: P, b: P) {
  const x = b[0] - a[0],
    y = b[1] - a[1];
  return dist(
    p,
    along(
      a,
      b,
      Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1),
        ),
      ),
    ),
  );
}
function cross(a: P, b: P, c: P, d: P) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    u = d[0] - c[0],
    v = d[1] - c[1],
    den = x * v - y * u;
  if (Math.abs(den) < 1e-9) return;
  const t = ((c[0] - a[0]) * v - (c[1] - a[1]) * u) / den;
  const k = ((c[0] - a[0]) * y - (c[1] - a[1]) * x) / den;
  if (t >= 0 && t <= 1 && k >= 0 && k <= 1) return t;
}
function segments(o: Item) {
  const pts = o.points || [];
  return pts.slice(1).map((b, i) => ({ a: pts[i], b, road: o }));
}
export function renew(
  items: Item[],
  city: string,
  box: Bounds,
  seed: number,
  count: number,
) {
  const local = items.filter((o) => o.map === city),
    rng = random(seed);
  const [l, t, r, b] = box,
    within = ([x, y]: P) => x >= l && x <= r && y >= t && y <= b;
  const wall = local.find((o) => o.kind === "城界")?.points;
  const blocked = local.filter(
    (o) => o.kind === "建筑" || (!o.points && (o.locked || o.entity_id)),
  );
  const water = local.filter((o) => o.kind === "河流").flatMap(segments);
  const streets = local.filter(
    (o) => o.kind === "道路" && !o.grade && o.points,
  );
  const all = streets.flatMap(segments);
  const changed: Item[] = [],
    added: Item[] = [];
  function safe(a: P, z: P) {
    if (
      wall &&
      ![0.1, 0.3, 0.5, 0.7, 0.9].every((f) => inside(wall, ...along(a, z, f)))
    )
      return false;
    if (
      blocked.some(
        (o) =>
          distance([o.x, o.y], a, z) <
          (o.footprint
            ? Math.hypot(o.footprint.front, o.footprint.depth) / 2
            : 9) +
            4,
      )
    )
      return false;
    return !water.some(
      (s) =>
        cross(a, z, s.a, s.b) !== undefined ||
        Math.min(
          distance(s.a, a, z),
          distance(s.b, a, z),
          distance(a, s.a, s.b),
          distance(z, s.a, s.b),
        ) <
          (s.road.width || 4) / 2 + 4,
    );
  }
  // Keep every existing endpoint, crossing and box boundary fixed. Only bend
  // unoccupied intervals between existing vertices on procedural side streets.
  const eligible = streets.filter(
    (o) =>
      o.generated &&
      o.subtype === "支路" &&
      !o.locked &&
      !o.entity_id &&
      !o.notes &&
      !o.omitted?.length &&
      o.points!.every(within),
  );
  for (const road of eligible) {
    if (changed.length >= count) break;
    const points = road.points!;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        z = points[i],
        length = dist(a, z);
      if (length < 62) continue;
      const start = along(a, z, 0.18),
        end = along(a, z, 0.82);
      if (!within(start) || !within(end)) continue;
      const m = along(a, z, 0.5),
        off = (rng() < 0.5 ? -1 : 1) * (5 + 9 * rng());
      m[0] += ((z[1] - a[1]) * off) / length;
      m[1] -= ((z[0] - a[0]) * off) / length;
      if (!within(m) || !safe(start, m) || !safe(m, end)) continue;
      if (
        all.some(
          (s) =>
            s.road !== road &&
            (cross(start, end, s.a, s.b) !== undefined ||
              cross(start, m, s.a, s.b) !== undefined ||
              cross(m, end, s.a, s.b) !== undefined ||
              Math.min(distance(s.a, start, end), distance(s.b, start, end)) <
                18),
        )
      )
        continue;
      const next = {
        ...road,
        points: [...points.slice(0, i), start, m, end, ...points.slice(i)],
      };
      changed.push(next);
      const idx = all.findIndex((s) => s.road === road && s.a === a);
      if (idx >= 0)
        all.splice(
          idx,
          1,
          ...segments({ ...next, points: [a, start, m, end] }).map((s) => ({
            ...s,
            road,
          })),
        );
      break;
    }
  }
  // Shoot a normal from a street to its nearest neighbour. Endpoints lie
  // exactly on both centre lines without rewriting protected source objects.
  const candidates = all.filter(
    (s) =>
      dist(s.a, s.b) > 20 &&
      Math.min(s.a[0], s.b[0]) <= r &&
      Math.max(s.a[0], s.b[0]) >= l &&
      Math.min(s.a[1], s.b[1]) <= b &&
      Math.max(s.a[1], s.b[1]) >= t,
  );
  for (
    let k = 0;
    k < Math.min(500, candidates.length * 16) && added.length < count;
    k++
  ) {
    const s = candidates[Math.floor(rng() * candidates.length)],
      p = along(s.a, s.b, 0.15 + 0.7 * rng());
    if (!within(p)) continue;
    const f = ((rng() < 0.5 ? 1 : -1) * 255) / dist(s.a, s.b),
      q: P = [p[0] + (s.b[1] - s.a[1]) * f, p[1] - (s.b[0] - s.a[0]) * f];
    let best = 1,
      target: Segment | undefined;
    for (const d of all) {
      if (d === s) continue;
      const hit = cross(p, q, d.a, d.b);
      if (hit !== undefined && hit < best) {
        best = hit;
        target = d;
      }
    }
    const end = along(p, q, best);
    if (
      !target ||
      target.road === s.road ||
      !within(end) ||
      dist(p, end) < 46 ||
      !safe(p, end)
    )
      continue;
    if (
      all.some(
        (d) =>
          d.road !== s.road &&
          d.road !== target!.road &&
          Math.min(
            distance(p, d.a, d.b),
            distance(end, d.a, d.b),
            distance(d.a, p, end),
            distance(d.b, p, end),
          ) < 28,
      )
    )
      continue;
    const road = {
      ...make("道路", ...along(p, end, 0.5), city, city),
      points: [p, end],
      width: 4,
      subtype: "支路",
      generated: true,
      name: "新巷 " + (streets.length + added.length + 1),
    };
    added.push(road);
    all.push({ a: p, b: end, road });
  }
  return { added, changed };
}
export function applyRenewal(items: Item[], plan: ReturnType<typeof renew>) {
  const byId = new Map(plan.changed.map((o) => [o.id, o]));
  return items.map((o) => byId.get(o.id) ?? o).concat(plan.added);
}
