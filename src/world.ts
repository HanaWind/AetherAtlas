export const W = 3200,
  H = 1800;
export type P = [number, number];
export const kinds = [
  "大陆",
  "国家",
  "城市",
  "村镇",
  "遗迹",
  "山峰",
  "森林",
  "港口",
  "神殿",
  "地名",
  "河流",
  "道路",
  "航线",
  "地貌",
  "疆域",
  "造陆",
  "挖海",
  "分区",
  "城界",
  "建筑",
] as const;
export type Kind = (typeof kinds)[number];
export type Item = {
  id: string;
  kind: Kind;
  name: string;
  x: number;
  y: number;
  parent: string;
  map: string;
  entity_id: string;
  color: string;
  notes: string;
  points?: P[];
  width?: number;
  subtype?: string;
  plan?: string;
};
export type Settings = {
  seed: number;
  layout: number;
  sea: number;
  rough: number;
  nations: number;
  towns: number;
  rivers?: number;
  roads?: number;
  ruins?: number;
  townPlan?: string;
};
export type World = {
  schema_version: "0.2";
  id: string;
  settings: Settings;
  items: Item[];
};
export const palette = [
  "#e9b4a5",
  "#a9cbb2",
  "#e5cf83",
  "#a3bed7",
  "#cdafd7",
  "#efc391",
  "#b5d8df",
  "#c6d393",
  "#e5a5b3",
  "#d4c5a0",
  "#8bc9c0",
  "#dba681",
];
export const greens = [
  "#5e975d",
  "#a7c775",
  "#dfc278",
  "#978677",
  "#e9f3f3",
  "#88bebb",
];
export const defaults: Settings = {
  seed: 32841,
  layout: 0,
  sea: 0,
  rough: 106,
  nations: 12,
  towns: 95,
};
export const uid = () => crypto.randomUUID();
export const make = (
  kind: Kind,
  x: number,
  y: number,
  map = "",
  parent = "",
): Item => ({
  id: uid(),
  kind,
  x,
  y,
  name: kind,
  map,
  parent,
  entity_id: "",
  color: "",
  notes: "",
});
export const index = (x: number, y: number) =>
  Math.floor(x * 2) + Math.floor(y * 2) * W;
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function near(list: Item[], x: number, y: number) {
  let best = Infinity,
    result: Item | undefined;
  for (const item of list) {
    const d = (x - item.x) ** 2 + (y - item.y) ** 2;
    if (d < best) {
      best = d;
      result = item;
    }
  }
  return result;
}
const names =
  "蓝汐 星岬 海棠 北辰 云泽 银泉 白桦 暮林 青崖 霜华 西陵 黎光 远岚 望川 澄海 龙脊 南烛 沧澜 雾谷 赤枫 落霞 松涛 晨曦 长风 翡翠 永冬".split(
    " ",
  );
export function generate(s: Settings, field: Uint8Array): World {
  const rng = random(s.seed),
    items: Item[] = [];
  const centers = [
    [
      [400, 420],
      [1170, 450],
    ],
    [[800, 450]],
    [
      [330, 260],
      [600, 570],
      [1050, 300],
      [1340, 570],
      [920, 710],
    ],
    [[800, 220]],
  ][s.layout];
  const lands = centers.map(([x, y], i) => ({
    ...make("大陆", x, y),
    name: ["西境大陆", "东境大陆", "凛冬群岛", "南风群岛", "流星列岛"][i],
  }));
  if (lands.length === 1) lands[0].name = "艾瑟大陆";
  items.push(...lands);
  // Distribute capitals by farthest-point sampling on dry land.
  const countries: Item[] = [],
    towns: Item[] = [];
  function pick(list: Item[], tries: number) {
    let score = -1,
      x = 0,
      y = 0;
    for (let i = 0; i < tries; i++) {
      const a = Math.floor(rng() * 1600),
        b = Math.floor(rng() * 900),
        z = field[index(a, b) * 4];
      if (z < 142) continue;
      const q = near(list, a, b),
        r = Math.min(z - 128, 70) + (q ? Math.hypot(q.x - a, q.y - b) : 0);
      if (r > score) {
        x = a;
        y = b;
        score = r;
      }
    }
    return [x, y];
  }
  for (let i = 0; i < s.nations; i++) {
    const [x, y] = pick(countries, 480);
    const country = {
      ...make("国家", x, y, "", near(lands, x, y)!.id),
      name: names[i] + ["王国", "联邦", "帝国", "公国"][i % 4],
      color: palette[i % palette.length],
    };
    countries.push(country);
    towns.push({
      ...make("城市", x, y, "", country.id),
      name: names[i] + "城",
    });
  }
  for (let i = 0; i < s.towns; i++) {
    const [x, y] = pick(towns, 80);
    if (!x) continue;
    const kind = (
      s.ruins === undefined ? i % 9 === 0 : (i * 37) % 100 < s.ruins
    )
      ? "遗迹"
      : i % 11 === 0
        ? "神殿"
        : i % 4 === 0
          ? "城市"
          : "村镇";
    towns.push({
      ...make(kind, x, y, "", near(countries, x, y)!.id),
      name:
        names[(i + 6) % names.length] +
        (kind === "村镇"
          ? ["镇", "村", "堡", "驿", "谷", "关", "丘"][
              Math.floor(i / names.length) % 7
            ]
          : kind),
    });
  }
  items.push(...countries, ...towns);
  for (const country of countries) {
    const local = towns.filter(
      (t) => t.parent === country.id && t.kind !== "遗迹",
    );
    local.slice(1).forEach((t, i) => {
      const a = near(local.slice(0, i + 1), t.x, t.y)!;
      if ((i * 43 + 13) % 100 >= (s.roads ?? 100)) return;
      const points: P[] = [];
      for (let k = 0; k <= 20; k++) {
        const x = a.x + ((t.x - a.x) * k) / 20,
          y = a.y + ((t.y - a.y) * k) / 20;
        if (field[index(x, y) * 4] < 128) return;
        const bend =
          Math.sin((Math.PI * k) / 20) * (Math.sin(k * 0.5) * 0.025 + 0.05);
        points.push([x + (t.y - a.y) * bend, y - (t.x - a.x) * bend]);
      }
      items.push({
        ...make("道路", a.x, a.y, "", country.id),
        name: a.name + "至" + t.name,
        points,
        width: 1,
      });
    });
  }
  // Seed a bucketed priority flood at sea level. A downstream link always
  // points at an already settled cell, including on plateaus and in basins.
  const n = 400 * 225,
    next = new Int32Array(n).fill(-2);
  const offset = (i: number) =>
    index((i % 400) * 4, Math.floor(i / 400) * 4) * 4;
  const buckets: number[][] = Array.from({ length: 256 }, () => []);
  const sources: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = offset(i);
    if (field[p] < 128) {
      next[i] = -1;
      buckets[0].push(i);
    } else if (field[p + 1] > 125) sources.push(i);
  }
  const dirs = [1, 401, 400, 399, -1, -401, -400, -399];
  for (let h = 0; h < 256; h++) {
    const q = buckets[h];
    for (let cursor = 0; cursor < q.length; cursor++) {
      const i = q[cursor],
        rotation = Math.floor(rng() * 8);
      for (let k = 0; k < 8; k++) {
        const j = i + dirs[(rotation + k) % 8];
        if (next[j] !== -2 || Math.abs((j % 400) - (i % 400)) > 1) continue;
        next[j] = i;
        const p = offset(j);
        const level = Math.floor(
          field[p + 1] * 0.75 + Math.max(0, field[p] - 128) * 0.32 + rng() * 16,
        );
        buckets[Math.max(level, h)].push(j);
      }
    }
  }
  const visited = new Set<number>();
  for (let k = 0; k < (s.rivers ?? 104) && sources.length; k++) {
    let i = sources[Math.floor(rng() * sources.length)];
    const points: P[] = [],
      path: number[] = [];
    while (i >= 0) {
      const x = (i % 400) * 4,
        y = Math.floor(i / 400) * 4;
      points.push([x, y]);
      if (visited.has(i) || next[i] === -1) break;
      path.push(i);
      i = next[i];
    }
    if (points.length < 13) continue;
    path.forEach((node) => visited.add(node));
    const [x, y] = points[0];
    items.push({
      ...make("河流", x, y, "", near(countries, x, y)!.id),
      points,
      width: points.length > 40 ? 1.65 : 1.05,
      name: names[k % names.length] + "河",
    });
  }
  for (const city of towns.filter((t) => t.kind === "城市")) {
    city.plan =
      s.townPlan && s.townPlan !== "混合"
        ? s.townPlan
        : plans[Math.floor(rng() * 3)];
    items.push(...cityPlan(city));
  }
  return { schema_version: "0.2", id: uid(), settings: s, items };
}
export const plans = ["古城", "棋盘", "滨河", "空白"];
export const zones = [
  "居住区",
  "商业区",
  "工坊区",
  "行政区",
  "神殿区",
  "园林",
  "港区",
  "学区",
];
export const zoneColors = [
  "#d9aa80",
  "#e9c373",
  "#b49085",
  "#b49bcc",
  "#e9a195",
  "#90bb87",
  "#86bfc6",
  "#91aadb",
];
export const buildings = [
  "民居",
  "市集",
  "工坊",
  "城堡",
  "神殿",
  "公园",
  "码头",
  "学院",
  "医院",
  "旅店",
];
export function inside(pts: P[], x: number, y: number) {
  let yes = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i],
      [u, v] = pts[j];
    if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) yes = !yes;
  }
  return yes;
}
export function center(points: P[]): P {
  return [
    points.reduce((n, p) => n + p[0], 0) / points.length,
    points.reduce((n, p) => n + p[1], 0) / points.length,
  ];
}
export function cityPlan(city: Item) {
  const layout = city.plan ?? "古城";
  if (layout === "空白") return [];
  const rng = random(Math.floor(city.x * 4837 + city.y * 811));
  const items: Item[] = [];
  const add = (kind: Kind, name: string, points: P[], width = 2) => {
    const o = {
      ...make(kind, ...center(points), city.id, city.id),
      name,
      points,
      width,
    };
    items.push(o);
    return o;
  };

  // Intersect parallel streets with each generated convex block. Store the
  // results as ordinary editable paths so a later redraw never regenerates them.
  function sideStreets() {
    for (const [i, z] of items.filter((o) => o.kind === "分区").entries()) {
      if (z.subtype === "园林") continue;
      const pts = z.points!;
      const angle =
        layout === "古城"
          ? Math.atan2(z.y - 450, z.x - 800)
          : i % 2
            ? Math.PI / 2
            : 0;
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      const offset = ([x, y]: P) => (y - z.y) * dx - (x - z.x) * dy;
      for (const k of [-132, -45, 45, 132]) {
        const hits: P[] = [];
        pts.forEach((a, j) => {
          const b = pts[(j + 1) % pts.length],
            u = offset(a),
            v = offset(b);
          if (u < k === v < k) return;
          const t = (k - u) / (v - u);
          hits.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        });
        if (
          hits.length !== 2 ||
          Math.hypot(hits[0][0] - hits[1][0], hits[0][1] - hits[1][1]) < 92
        )
          continue;
        const street = add(
          "道路",
          names[i] +
            ["西巷", "南巷", "北巷", "东巷"][[-132, -45, 45, 132].indexOf(k)],
          hits,
          4,
        );
        street.subtype = "支路";
      }
    }
    return items;
  }
  if (layout === "古城") {
    // Clip each district to the old town wall and bisectors of neighbouring centres.
    const wall: P[] = Array.from({ length: 15 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 15;
      return [800 + 690 * Math.cos(a), 450 + 386 * Math.sin(a)];
    });
    add("城界", city.name + "旧城墙", wall, 6);
    const seeds: P[] = [[800, 450]];
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 + rng() * 0.25,
        r = i % 3 === 0 ? 0.45 : 0.68 + rng() * 0.18;
      seeds.push([800 + 620 * Math.cos(a) * r, 450 + 350 * Math.sin(a) * r]);
    }
    const edges = new Set<string>();
    for (const [i, p] of seeds.entries()) {
      let poly = wall;
      for (const q of seeds) {
        if (q === p) continue;
        const side = ([x, y]: P) =>
          (x - (q[0] + p[0]) / 2) * (q[0] - p[0]) +
          (y - (q[1] + p[1]) / 2) * (q[1] - p[1]);
        const result: P[] = [];
        poly.forEach((a, k) => {
          const b = poly[(k + 1) % poly.length],
            u = side(a),
            v = side(b);
          if (u <= 0) result.push(a);
          if (u > 0 !== v > 0)
            result.push([
              a[0] + ((b[0] - a[0]) * u) / (u - v),
              a[1] + ((b[1] - a[1]) * u) / (u - v),
            ]);
        });
        poly = result;
      }
      const type = (i + 3) % zones.length;
      const zone = add("分区", names[i] + zones[type], poly);
      zone.subtype = zones[type];
      zone.color = zoneColors[type];
      items.push({
        ...make("建筑", zone.x, zone.y, city.id, zone.id),
        name: names[i] + buildings[type],
        subtype: buildings[type],
      });
      poly.forEach((a, j) => {
        const b = poly[(j + 1) % poly.length];
        const key = [a, b]
          .map((p) => p.map(Math.round).join(","))
          .sort()
          .join("/");
        if (edges.has(key)) add("道路", names[i] + (j + 1) + "巷", [a, b], 6);
        edges.add(key);
      });
    }
    return sideStreets();
  }
  const cols = layout === "棋盘" ? 5 : 4,
    rows = 3;
  const grid: P[][] = Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i) => {
      const x = i / cols - 0.5,
        y = j / rows - 0.5;
      const bend = layout === "古城" ? 1 - y * y * 0.87 : 1;
      const jitter = layout === "棋盘" ? 12 : 110;
      return [
        800 + x * 1350 * bend + (rng() - 0.5) * jitter,
        450 +
          y * 720 * (layout === "古城" ? 1 - x * x * 0.7 : 1) +
          (rng() - 0.5) * jitter +
          (layout === "滨河" ? Math.cos(i * 1.45) * 52 : 0),
      ] as P;
    }),
  );
  const boundary = [
    ...grid[0],
    ...grid.slice(1).map((r) => r[cols]),
    ...grid[rows].slice(0, -1).reverse(),
    ...grid
      .slice(1, -1)
      .reverse()
      .map((r) => r[0]),
  ];
  add("城界", city.name + "城界", boundary, 5);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const pts = [
        grid[j][i],
        grid[j][i + 1],
        grid[j + 1][i + 1],
        grid[j + 1][i],
      ];
      const type =
        layout === "滨河" && i === 2 && j === 1
          ? 6
          : (i + j * cols) % zones.length;
      const zone = add("分区", names[j * cols + i] + zones[type], pts);
      zone.subtype = zones[type];
      zone.color = zoneColors[type];
      const building = make("建筑", zone.x, zone.y, city.id, zone.id);
      building.subtype = buildings[type];
      building.name = names[j * cols + i] + buildings[type];
      items.push(building);
    }
  for (let j = 1; j < rows; j++) add("道路", names[j] + "横街", grid[j], 10);
  for (let i = 1; i < cols; i++) {
    const line = grid.map((r) => r[i]);
    if (layout === "滨河" && i === 2)
      add(
        "河流",
        "穿城河",
        [[line[0][0], 0], ...line, [line.at(-1)![0], 900]],
        28,
      );
    else add("道路", names[i] + "大道", line, 11);
  }
  return sideStreets();
}
export function validate(d: World) {
  if (
    d?.schema_version !== "0.2" ||
    !Array.isArray(d.items) ||
    !d.settings ||
    !Object.keys(defaults).every((k) =>
      Number.isFinite(d.settings[k as keyof Settings]),
    )
  )
    throw Error("请选择 0.2 世界地图，旧工程请从岛屿画室打开");
  const ids = new Set(d.items.map((i) => i.id));
  if (
    ids.size !== d.items.length ||
    d.items.some(
      (i) =>
        !kinds.includes(i.kind) ||
        ![i.name, i.parent, i.id, i.map, i.color, i.notes, i.entity_id].every(
          (x) => typeof x === "string",
        ) ||
        ![i.x, i.y].every((v) => Number.isFinite(v) && Math.abs(v) < 10000) ||
        (i.width !== undefined &&
          (!Number.isFinite(i.width) || i.width <= 0 || i.width > 120)) ||
        (["地貌", "疆域", "造陆", "挖海", "分区", "城界"].includes(i.kind) &&
          !i.points) ||
        (i.map && !ids.has(i.map)) ||
        (i.parent && !ids.has(i.parent)) ||
        (i.points &&
          (!Array.isArray(i.points) ||
            !i.points.length ||
            !i.points.every(
              (p) =>
                Array.isArray(p) &&
                p.length === 2 &&
                p.every((v) => Number.isFinite(v) && Math.abs(v) < 10000),
            ))),
    )
  )
    throw Error("工程对象或层级无效");
  return d;
}
