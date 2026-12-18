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
  locked?: boolean;
  generated?: boolean;
  grade?: -1 | 0 | 1;
  urban?: { seed: number; density: number; size: number };
  footprint?: { front: number; depth: number; angle: number };
  frontage?: {
    side: "双侧" | "左侧" | "右侧" | "关闭";
    spacing: number;
    setback: number;
  };
  omitted?: number[];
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
  bathymetry?: boolean;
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
  "阿尔登 瓦尔蒙 埃斯特维尔 白荆 黎文塔尔 格雷汶 诺森 艾尔德 维斯塔 黑松 布莱恩 索兰 赫尔曼 洛瑟恩 凯尔文 奥斯温 圣洛兰 维兰德 银杉 塞维尔 伊斯顿 兰斯特 霍尔姆 维尔纳 多恩 卡斯特".split(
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
    name: ["埃瑞多斯", "瓦伦提亚", "赫斯佩群岛", "阿斯特拉群岛", "诺德诸岛"][i],
  }));
  if (lands.length === 1) lands[0].name = "艾瑟利亚";
  items.push(...lands);
  // Distribute capitals by farthest-point sampling on dry land.
  const capitals =
    "洛恩堡 维斯特城 诺瓦里斯 灰隼堡 埃文郡 白石城 卡尔登 圣维克托 伊莱恩 阿瓦隆 索尔海姆 弗雷堡 格林菲尔 特里安 维斯洛 赫兰堡 罗森塔尔 克莱恩 费尔蒙 德文郡 奥尔维特 布莱克伍德 西尔维亚 艾登堡".split(
      " ",
    );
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
      name:
        names[(i + (s.seed % 26)) % 26] +
        ["王国", "自由邦", "帝国", "公国"][i % 4],
      color: palette[i % palette.length],
    };
    countries.push(country);
    towns.push({
      ...make("城市", x, y, "", country.id),
      name: capitals[i],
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
        names[(i + s.seed) % 26] +
        (kind === "村镇"
          ? [
              "溪镇",
              "河谷",
              "村",
              "堡",
              "磨坊",
              "林地",
              "丘陵",
              "渡口",
              "牧场",
              "庄园",
              "山口",
              "庄",
            ][Math.floor(i / 26)]
          : kind === "城市"
            ? [
                "城",
                "堡",
                "郡",
                "高地",
                "城塞",
                "新城",
                "王庭",
                "山城",
                "城邦",
                "谷地",
                "市镇",
                "领",
              ][Math.floor(i / 26)]
            : kind === "神殿"
              ? "圣堂"
              : [
                  "修道院遗址",
                  "古堡废墟",
                  "地下墓园",
                  "断塔",
                  "旧要塞",
                  "石环",
                  "古道遗址",
                  "王陵",
                  "圣坛遗址",
                  "废弃矿坑",
                  "遗迹",
                  "古战场",
                ][Math.floor(i / 26)]),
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
      const points = landRoute([a.x, a.y], [t.x, t.y], field);
      if (!points) return;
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
        : ["多中心", "多中心", "环放", "滨河", "古城", "棋盘"][
            Math.floor(rng() * 6)
          ];
    city.urban = {
      seed: Math.floor(rng() * 1000000),
      density: 70 + Math.floor(rng() * 65),
      size: 70 + Math.floor(rng() * 65),
    };
    items.push(...cityPlan(city));
  }
  for (const v of towns.filter((t) => t.kind === "村镇")) {
    v.plan = rng() < 0.55 ? "沿街村" : "集市镇";
    v.urban = {
      seed: Math.floor(rng() * 1000000),
      size: 70 + Math.floor(rng() * 55),
      density: 90,
    };
    items.push(...cityPlan(v));
  }
  return { schema_version: "0.2", id: uid(), settings: s, items };
}
export const villages = ["沿街村", "集市镇", "空白"];
export const plans = ["多中心", "环放", "古城", "棋盘", "滨河", "空白"];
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
  const rng = random(
    city.urban?.seed ?? Math.floor(city.x * 4837 + city.y * 811),
  );
  const density = (city.urban?.density ?? 100) / 100;
  const streets =
    "白鹿 银杯 玫瑰 铁匠 钟楼 月桂 织工 王冠 石桥 金狮 橡木 猎鹰 诗人 修士 荆棘 旧井".split(
      " ",
    );
  const items: Item[] = [];
  const add = (kind: Kind, name: string, points: P[], width = 2) => {
    const o = {
      ...make(kind, ...center(points), city.id, city.id),
      generated: true,
      name,
      points,
      width,
    };
    items.push(o);
    return o;
  };

  if (city.kind === "村镇") {
    const village = layout !== "集市镇",
      x = 800 + (rng() - 0.5) * 170,
      y = 450 + (rng() - 0.5) * 100;
    const west = 260 + rng() * 90,
      east = 1300 - rng() * 100,
      top = village ? 275 : 190,
      bottom = 900 - top;
    const a: P = [west, y - 50],
      b: P = [east, y + 55],
      m: P = [x, y],
      n: P = [x - 60, top],
      q: P = [x + 55, bottom];
    const wall: P[] = [
      [west + 65, top],
      n,
      [east - 90, top + 20],
      b,
      [east - 40, bottom],
      q,
      [west + 40, bottom - 20],
      a,
    ];
    add("城界", city.name + "辖界", wall);
    const regions: P[][] = village
      ? [
          [wall[0], n, q, wall[6], a],
          [n, wall[2], b, wall[4], q],
        ]
      : [
          [wall[0], n, m, a],
          [n, wall[2], b, m],
          [a, m, q, wall[6]],
          [m, b, wall[4], q],
        ];
    regions.forEach((poly, j) => {
      const z = add(
        "分区",
        ["教堂山", "旧集市", "牧羊人坡", "石桥街区"][j],
        poly,
      );
      z.subtype = zones[[4, 1, 0, 2][j]];
      z.color = zoneColors[[4, 1, 0, 2][j]];
      items.push({
        ...make("建筑", z.x, z.y, city.id, z.id),
        name: ["圣艾琳礼拜堂", "橡树集市", "牧羊人旅店", "铁匠铺"][j],
        subtype: ["神殿", "市集", "旅店", "工坊"][j],
      });
    });
    const main = add(
      "道路",
      "驿道",
      [a, [x - 180, y + 24], m, [x + 145, y - 22], b],
      10,
    );
    main.frontage = { side: "双侧", spacing: village ? 65 : 45, setback: 8 };
    const lane = add("道路", "教堂路", village ? [m, n] : [n, m, q], 6);
    lane.frontage = { side: "双侧", spacing: 58, setback: 6 };
    if (!village) {
      const p: P = [x + 145, y - 22];
      add(
        "道路",
        "集市巷",
        [p, [x + 180, y + 125], [x + (55 * 120) / (bottom - y), y + 120]],
        4,
      ).subtype = "支路";
    }
    return items;
  }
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

  // Ring boulevards and uneven spokes share nodes, including the wrap seam.
  if (layout === "环放") {
    const n = 8 + 2 * Math.floor(rng() * 3),
      phase = rng() * Math.PI * 2,
      stretch = 0.85 + rng() * 0.15;
    const turns = Array.from(
      { length: n },
      (_, i) => phase + ((i + rng() * 0.33) * Math.PI * 2) / n,
    );
    const radii = turns.map(() => 0.88 + 0.12 * rng());
    const rings = Math.round(3 * density) + 2;
    const mesh = Array.from({ length: rings + 1 }, (_, j) =>
      turns.map((t, i): P => {
        const k = j / rings,
          r = (0.12 + 0.88 * k) * radii[i],
          a = t + 0.14 * Math.sin(k * 4 + phase);
        return [
          800 + 630 * stretch * r * Math.cos(a) + 55 * k,
          450 + 390 * r * Math.sin(a),
        ];
      }),
    );
    const loop = (j: number) => [...mesh[j], mesh[j][0]];
    add("城界", city.name + "市界", mesh[rings]);
    for (let j = 0; j <= rings; j++) {
      const road = add(
        "道路",
        j === 0 ? "中心广场" : names[j] + "环路",
        loop(j),
        j % 2 ? 5 : 10,
      );
      road.subtype = j % 2 ? "支路" : "主干道";
    }
    const plaza = add("分区", "中心广场", mesh[0]);
    plaza.subtype = "行政区";
    plaza.color = zoneColors[3];
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const spoke = add(
        "道路",
        names[i] + "大道",
        mesh.map((r) => r[i]),
        i % 3 === 0 ? 12 : 7,
      );
      spoke.subtype = i % 3 === 0 ? "主干道" : "次干道";
      const poly = [
        ...mesh.map((r) => r[i]),
        ...mesh.map((r) => r[next]).reverse(),
      ];
      const type = i % zones.length,
        z = add("分区", names[i] + zones[type], poly);
      z.subtype = zones[type];
      z.color = zoneColors[type];
      const j = Math.floor(rings / 2);
      const [x, y] = center([
        mesh[j][i],
        mesh[j][next],
        mesh[j + 1][next],
        mesh[j + 1][i],
      ]);
      z.x = x;
      z.y = y;
      items.push({
        ...make("建筑", x, y, city.id, z.id),
        name: names[i] + buildings[type],
        subtype: buildings[type],
      });
      const start = 1 + Math.floor(rng() * 2);
      const branch = mesh.slice(start).map((r) => center([r[i], r[next]]));
      add("道路", names[i] + "街", branch, 4).subtype = "支路";
    }
    return items;
  }
  const organic = layout === "多中心";
  if (layout === "古城" || organic) {
    // Clip each district to the old town wall and bisectors of neighbouring centres.
    const warp = organic ? (rng() - 0.5) * 0.48 : 0,
      phase = organic ? rng() * 6 : 0;
    const wall: P[] = Array.from({ length: 15 }, (_, i) => {
      const a = (i * 2 * Math.PI) / 15 + phase;
      if (organic)
        return [
          800 + 655 * Math.cos(a) + warp * 300 * Math.sin(a),
          450 + 365 * Math.sin(a) + warp * 200 * Math.cos(a),
        ];
      return [800 + 690 * Math.cos(a), 450 + 386 * Math.sin(a)];
    });
    add("城界", city.name + (organic ? "市界" : "旧城墙"), wall, 6);
    const seeds: P[] = [[800, 450]];
    if (organic) {
      const count = 9 + Math.floor(rng() * 7);
      const hubs: P[] = [
        [470 + 100 * rng(), 300 + 300 * rng()],
        [1060 + 80 * rng(), 300 + 300 * rng()],
      ];
      seeds.push(...hubs);
      for (let i = 0; i < 300 && seeds.length < count; i++) {
        const angle = rng() * Math.PI * 2,
          r = Math.sqrt(rng()) * 0.91;
        const p: P = [
          800 + 610 * r * Math.cos(angle) + warp * 300 * r * Math.sin(angle),
          450 + 345 * r * Math.sin(angle) + warp * 200 * r * Math.cos(angle),
        ];
        if (
          inside(wall, ...p) &&
          seeds.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 145)
        )
          seeds.push(p);
      }
    } else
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
      const type = organic
        ? i === 0
          ? 3
          : i < 3
            ? 1
            : [0, 0, 0, 2, 4, 5, 7][Math.floor(rng() * 7)]
        : (i + 3) % zones.length;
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
        if (edges.has(key)) {
          const major = organic && i % 3 === 0;
          add(
            "道路",
            names[i] + streets[j % streets.length] + (major ? "大道" : "街"),
            [a, b],
            major ? 12 : 6,
          );
        }
        edges.add(key);
      });
    }
    if (organic) {
      // Recursively split convex districts into differently oriented city blocks.
      for (const [i, zone] of items
        .filter((o) => o.kind === "分区")
        .entries()) {
        if (zone.subtype === "园林") continue;
        const spacing = (i < 3 ? 75 : 102) / density;
        let seq = 0;
        function divide(poly: P[], depth: number) {
          if (depth > 5 || poly.length < 3) return;
          let longest = 0,
            theta = 0;
          poly.forEach(([x, y], k) => {
            const [u, v] = poly[(k + 1) % poly.length],
              len = Math.hypot(u - x, v - y);
            if (len > longest) {
              longest = len;
              theta = Math.atan2(v - y, u - x);
            }
          });
          const angle = theta + (rng() - 0.5) * 0.36;
          const axis = ([x, y]: P) => x * Math.cos(angle) + y * Math.sin(angle);
          const values = poly.map(axis),
            lo = Math.min(...values),
            hi = Math.max(...values);
          if (hi - lo < spacing * 1.65) return;
          const cut = lo + (hi - lo) * (0.37 + 0.26 * rng());
          const left: P[] = [],
            right: P[] = [],
            line: P[] = [];
          poly.forEach((a, k) => {
            const b = poly[(k + 1) % poly.length],
              u = axis(a) - cut,
              v = axis(b) - cut;
            (u < 0 ? left : right).push(a);
            if (u < 0 !== v < 0) {
              const t = u / (u - v),
                p: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
              line.push(p);
              left.push(p);
              right.push(p);
            }
          });
          if (
            line.length !== 2 ||
            Math.hypot(line[0][0] - line[1][0], line[0][1] - line[1][1]) < 48
          )
            return;
          const road = add(
            "道路",
            names[i] + streets[seq++ % streets.length] + (depth ? "巷" : "街"),
            line,
            depth ? 4 : 7,
          );
          road.subtype = depth ? "支路" : "次干道";
          divide(left, depth + 1);
          divide(right, depth + 1);
        }
        divide(zone.points!, 0);
      }
      // Apply the same piecewise affine terrain bends to every segment.
      // Splitting at each change of slope preserves T junctions and shared edges.
      const tilt = Math.sin(phase * 4) * 0.09;
      const horizontal = Array.from(
        { length: 11 },
        (_, i) =>
          Math.sin(i * 0.79 + phase) * 66 + Math.sin(i * 1.7 - phase) * 16,
      );
      const vertical = Array.from(
        { length: 19 },
        (_, i) =>
          Math.sin(i * 0.8 - phase) * 43 + Math.cos(i * 1.4 + phase) * 16,
      );
      function offset(t: number, values: number[]) {
        const idx = Math.floor(t / 90);
        return values[idx] + (values[idx + 1] - values[idx]) * (t / 90 - idx);
      }
      function bend([x, y]: P): P {
        return [
          800 + (x - 800) * 0.97 + offset(y, horizontal),
          450 + (y - 450) * 0.84 + offset(x, vertical) + (x - 800) * tilt,
        ];
      }
      for (const o of items) {
        const pts = o.points;
        if (pts) {
          const poly: P[] = [];
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i],
              b = pts[(i + 1) % pts.length];
            poly.push(bend(a));
            if (o.kind === "道路" && i === pts.length - 1) break;
            const cuts = new Set<number>();
            for (const axis of [0, 1]) {
              const min = Math.min(a[axis], b[axis]),
                max = Math.max(a[axis], b[axis]);
              for (let v = (Math.floor(min / 90) + 1) * 90; v < max; v += 90)
                cuts.add((v - a[axis]) / (b[axis] - a[axis]));
            }
            for (const t of [...cuts].sort((a, b) => a - b))
              poly.push(
                bend([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]),
              );
          }
          o.points = poly;
        }
        [o.x, o.y] = bend([o.x, o.y]);
      }
      return items;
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
        (i.grade !== undefined &&
          (![-1, 0, 1].includes(i.grade) || i.kind !== "道路")) ||
        (i.locked !== undefined && typeof i.locked !== "boolean") ||
        (i.generated !== undefined && typeof i.generated !== "boolean") ||
        (i.urban !== undefined &&
          (!i.urban ||
            !["城市", "村镇"].includes(i.kind) ||
            !Number.isSafeInteger(i.urban.seed) ||
            ![i.urban.density, i.urban.size].every(
              (n) => Number.isFinite(n) && n >= 50 && n <= 160,
            ))) ||
        ![i.name, i.parent, i.id, i.map, i.color, i.notes, i.entity_id].every(
          (x) => typeof x === "string",
        ) ||
        ![i.x, i.y].every((v) => Number.isFinite(v) && Math.abs(v) < 10000) ||
        (i.footprint !== undefined &&
          (!i.footprint ||
            i.kind !== "建筑" ||
            !i.map ||
            !!i.points ||
            ![i.footprint.front, i.footprint.depth].every(
              (n) => Number.isFinite(n) && n >= 2 && n <= 120,
            ) ||
            !Number.isFinite(i.footprint.angle) ||
            Math.abs(i.footprint.angle) > 360)) ||
        (i.frontage !== undefined &&
          (!i.frontage ||
            i.kind !== "道路" ||
            !["双侧", "左侧", "右侧", "关闭"].includes(i.frontage.side) ||
            !Number.isFinite(i.frontage.spacing) ||
            i.frontage.spacing < 14 ||
            i.frontage.spacing > 80 ||
            !Number.isFinite(i.frontage.setback) ||
            i.frontage.setback < 0 ||
            i.frontage.setback > 50)) ||
        (i.omitted !== undefined &&
          (!Array.isArray(i.omitted) ||
            !i.omitted.every((n) => Number.isSafeInteger(n) && n >= 0))) ||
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

// Bounded A* on a local lattice. Sample each edge against the full terrain,
// including the last off-grid connection. Never bridge an unreachable gap.
export function landRoute(start: P, end: P, field: Uint8Array) {
  const height = (p: P) => field[index(...p) * 4];
  function cost(a: P, b: P) {
    const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const steps = Math.max(1, Math.ceil(distance * 4));
    let last = height(a),
      weight = distance;
    if (last < 128) return Infinity;
    for (let i = 1; i <= steps; i++) {
      const h = height([
        a[0] + ((b[0] - a[0]) * i) / steps,
        a[1] + ((b[1] - a[1]) * i) / steps,
      ]);
      if (h < 128) return Infinity;
      weight += Math.abs(h - last) * 0.13;
      last = h;
    }
    return weight;
  }
  type Step = { p: P; g: number; f: number; prev?: Step };
  const queue: Step[] = [{ p: start, g: 0, f: 0 }];
  const best = new Map<number, number>([[index(...start), 0]]);
  for (let budget = 4096; queue.length && budget > 0; budget--) {
    const node = queue.pop()!,
      [x, y] = node.p;
    if (node.g !== best.get(index(x, y))) continue;
    if (
      Math.hypot(x - end[0], y - end[1]) <= 8 &&
      Number.isFinite(cost(node.p, end))
    ) {
      const path: P[] = [end];
      for (let n: Step | undefined = node; n; n = n.prev) {
        if (n.p[0] === path.at(-1)![0] && n.p[1] === path.at(-1)![1]) continue;
        const a = path.at(-1),
          b = path.at(-2);
        if (
          a &&
          b &&
          (a[0] - b[0]) * (n.p[1] - a[1]) === (a[1] - b[1]) * (n.p[0] - a[0])
        )
          path.pop();
        path.push(n.p);
      }
      return path.length > 1 ? path.reverse() : undefined;
    }
    for (let dx = -5; dx <= 5; dx += 5)
      for (let dy = -5; dy <= 5; dy += 5) {
        const p: P = [x + dx, y + dy];
        if (
          (!dx && !dy) ||
          p[0] < 0 ||
          p[1] < 0 ||
          p[0] >= W / 2 ||
          p[1] >= H / 2
        )
          continue;
        const key = index(...p),
          old = best.get(key) ?? Infinity;
        if (old <= node.g + 5) continue;
        const g = node.g + cost(node.p, p);
        if (g >= old) continue;
        best.set(key, g);
        const f = g + Math.hypot(p[0] - end[0], p[1] - end[1]);
        let lo = 0,
          hi = queue.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (queue[mid].f > f) lo = mid + 1;
          else hi = mid;
        }
        queue.splice(lo, 0, { p, g, f, prev: node });
      }
  }
}
