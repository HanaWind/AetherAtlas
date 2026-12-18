import { relativeZoom, shown, settlement, detailAt, ocean } from "./levels";
import { marker } from "./markers";
import { polygon } from "./district";
import { worldCamera } from "./navigation";
import { biome, terrainTiles } from "./terrainDetail";
import {
  type CityGhost,
  area,
  districts,
  symbol,
  cityDetail,
} from "./district";
import type { Preferences } from "./desktop";
import { type Item, type P, W, H, index, near, random } from "./world";
export type Camera = { x: number; y: number; z: number };
export const modes = ["政区", "地貌", "古典"] as const;
export type Mode = (typeof modes)[number];
export const layers = [
  "国界",
  "地名",
  "城镇",
  "遗迹",
  "河流",
  "道路",
  "网格",
] as const;
export type Layers = Record<(typeof layers)[number], boolean>;
export const isBrush = (i: Item) =>
  ["造陆", "挖海", "地貌", "疆域"].includes(i.kind);
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const biomes = [
  "#77ac74",
  "#468967",
  "#a4bf6d",
  "#d6ca86",
  "#b59c76",
  "#736d60",
  "#f2f2e9",
  "#efd49a",
].map(rgb);
export function baseMap(
  field: Uint8Array,
  items: Item[],
  mode: Mode,
  borders: boolean,
) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(W, H),
    out = img.data;
  const nations = items.filter((i) => i.kind === "国家"),
    paints = items.filter(isBrush);
  const colors = nations.map((n) => rgb(n.color));
  const land = new Uint8Array(W * H),
    owner = new Uint16Array(W * H),
    climate = new Uint16Array(W * H);
  const districtsById = new Map(
    items
      .filter((o) => !o.map && o.kind === "分区")
      .map((o) => [o.id, o.parent]),
  );
  const seats = nations.map((n) =>
    items.filter(
      (o) =>
        o.kind === "城市" &&
        !o.map &&
        (districtsById.get(o.parent) ?? o.parent) === n.id,
    ),
  );
  const municipality = new Uint16Array(W * H),
    catchments = new Uint16Array(800 * 450);
  const table = new Uint16Array(800 * 450);
  for (let j = 0; j < table.length; j++)
    table[j] = nations.indexOf(
      near(nations, (j % 800) * 2, Math.floor(j / 800) * 2)!,
    );
  for (let j = 0; j < table.length; j++) {
    const list = seats[table[j]];
    if (list?.length > 1)
      catchments[j] =
        list.indexOf(near(list, (j % 800) * 2, Math.floor(j / 800) * 2)!) + 1;
  }
  for (let i = 0; i < land.length; i++) {
    const k = i * 4;
    land[i] = field[k];
    const x = Math.max(
      0,
      Math.min(799, (((i % W) + (field[k + 2] - 128) * 0.48) / 4) | 0),
    );
    const y = Math.max(
      0,
      Math.min(
        449,
        ((Math.floor(i / W) + (field[k + 3] - 128) * 0.67) / 4) | 0,
      ),
    );
    owner[i] = table[y * 800 + x];
    municipality[i] = catchments[y * 800 + x];
  }
  // Replay local edits independently so style changes preserve every stroke.
  const pigments = paints.map((p) => rgb(p.color));
  for (let j = 0; j < paints.length; j++) {
    const p = paints[j],
      pts = p.points!,
      r = Math.max(1, p.width || 15);
    const territory = nations.findIndex((n) => n.id === p.parent);
    const stamp = (x: number, y: number) => {
      for (
        let b = Math.max(0, Math.ceil(y - r));
        b <= Math.min(H - 1, y + r);
        b++
      ) {
        const half = Math.sqrt(r * r - (b - y) ** 2);
        for (
          let a = Math.max(0, Math.ceil(x - half));
          a <= Math.min(W - 1, x + half);
          a++
        ) {
          const i = b * W + a;
          if (p.kind === "造陆") land[i] = 202;
          if (p.kind === "挖海") land[i] = 48;
          if (p.kind === "疆域") {
            owner[i] = territory;
            municipality[i] = 0;
          }
          if (p.kind === "地貌") climate[i] = j + 1;
        }
      }
    };
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i],
        [u, v] = pts[i - 1] || pts[i],
        count = Math.max(1, Math.ceil((Math.hypot(x - u, y - v) * 6) / r));
      for (let t = 1; t <= count; t++)
        stamp((u + ((x - u) * t) / count) * 2, (v + ((y - v) * t) / count) * 2);
    }
  }
  const vintage = mode === "古典",
    physical = mode === "地貌";
  const classes = new Uint16Array(W * H);
  const divisions = new Path2D();
  const sea = rgb(vintage ? "#3d5970" : "#198cd5");
  const sand = rgb(vintage ? "#e4c694" : "#d4d498");
  const rng = random(42);
  const coast = new Path2D(),
    frontier = new Path2D();
  // March over four neighbouring samples. Boundary strokes remain sharp at every zoom.
  function trace(
    path: Path2D,
    i: number,
    a: number,
    b: number,
    c: number,
    d: number,
  ) {
    const x = (i % W) * 0.5 + 0.25,
      y = Math.floor(i / W) * 0.5 + 0.25;
    let first = true;
    function edge(x: number, y: number) {
      if (first) path.moveTo(x, y);
      else path.lineTo(x, y);
      first = !first;
    }
    if (a !== b) edge(x + 0.25, y);
    if (b !== c) edge(x + 0.5, y + 0.25);
    if (c !== d) edge(x + 0.25, y + 0.5);
    if (d !== a) edge(x, y + 0.25);
  }
  for (let i = 0; i < land.length; i++) {
    const k = i * 4,
      d = land[i],
      h = field[k + 1],
      wet = field[k + 2];
    const grain = (rng() - 0.5) * (vintage ? 20 : 8);
    if (i < land.length - W - 1 && i % W !== W - 1) {
      const a = +(d >= 128),
        b = +(land[i + 1] >= 128),
        c = +(land[i + W + 1] >= 128),
        e = +(land[i + W] >= 128);
      if (
        a &&
        b &&
        c &&
        e &&
        municipality[i] &&
        municipality[i + 1] &&
        municipality[i + W] &&
        municipality[i + W + 1] &&
        owner[i] === owner[i + 1] &&
        owner[i] === owner[i + W] &&
        owner[i] === owner[i + W + 1] &&
        (municipality[i] !== municipality[i + 1] ||
          municipality[i] !== municipality[i + W] ||
          municipality[i] !== municipality[i + W + 1])
      )
        trace(
          divisions,
          i,
          municipality[i],
          municipality[i + 1],
          municipality[i + W + 1],
          municipality[i + W],
        );
      if (a !== b || a !== c || a !== e) trace(coast, i, a, b, c, e);
      else if (
        a &&
        borders &&
        (owner[i] !== owner[i + 1] ||
          owner[i] !== owner[i + W] ||
          owner[i] !== owner[i + W + 1])
      )
        trace(
          frontier,
          i,
          owner[i],
          owner[i + 1],
          owner[i + W + 1],
          owner[i + W],
        );
    }
    let color = sea,
      light = grain;
    if (d < 128) {
      color = ocean[d];
      light = grain * 0.4;
      if (vintage) light -= 14;
      if (
        land[i - 2] >= 128 ||
        land[i + 2] >= 128 ||
        land[i - W * 2] >= 128 ||
        land[i + W * 2] >= 128
      )
        light += 10;
    } else {
      const shore =
        land[i - 2] < 128 ||
        land[i + 2] < 128 ||
        land[i - W * 2] < 128 ||
        land[i + W * 2] < 128;
      const edge = owner[i] !== owner[i - 2] || owner[i] !== owner[i - W * 2];
      if (physical) {
        color = pigments[climate[i] - 1] || biomes[biome(h, wet)];
        classes![i] = climate[i] ? climate[i] + 9 : biomes.indexOf(color) + 1;
        light +=
          (h - (field[k + 1 - 4 * W - 4] ?? h)) * 0.95 + (h % 20 < 2 ? -6 : 0);
      } else {
        classes[i] = owner[i] + 10;
        color = colors[owner[i]] || sand;
        light += vintage ? -14 : 6;
        light += (h - (field[k + 1 - 4 * W - 4] ?? h)) * 0.26;
      }
      if (edge && borders) light -= physical ? 12 : 24;
      if (shore) light -= 30;
    }
    out[k] = color[0] + light;
    out[k + 1] = color[1] + light;
    out[k + 2] = color[2] + light;
    out[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return {
    divisions,
    detail: terrainTiles(W, H, classes, out, field),
    canvas,
    coast,
    frontier,
    at: (x: number, y: number) =>
      land[index(x, y)] >= 128 ? nations[owner[index(x, y)]] : undefined,
  };
}
export function line(c: CanvasRenderingContext2D, points: P[]) {
  c.beginPath();
  c.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [a, b] = points[i];
    c.quadraticCurveTo(x, y, (x + a) / 2, (y + b) / 2);
  }
  c.lineTo(...points[points.length - 1]);
  c.stroke();
}
export function drawAtlas(
  c: CanvasRenderingContext2D,
  base: ReturnType<typeof baseMap> | undefined,
  items: Item[],
  city: string,
  view: Camera,
  mode: Mode,
  show: Layers,
  selection = "",
  exporting = false,
  prefs: Preferences,
  ghost?: CityGhost,
) {
  const { z, x, y } = view;
  const k = exporting
    ? 6
    : relativeZoom(
        z,
        c.canvas.clientWidth || c.canvas.width,
        c.canvas.clientHeight || c.canvas.height,
      );
  c.save();
  c.fillStyle = "#101e2b";
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  const town =
    city && !exporting && prefs.continuous
      ? items.find((o) => o.id === city)
      : undefined;
  if (town && base) {
    const globe = worldCamera(view, town);
    c.save();
    c.translate(globe.x, globe.y);
    c.scale(globe.z, globe.z);
    c.beginPath();
    c.rect(0, 0, 1600, 900);
    c.clip();
    c.drawImage(base.canvas, 0, 0, 1600, 900);
    if (prefs.terrain) base.detail?.(c);
    c.lineWidth = 1.5 / globe.z;
    c.strokeStyle = "#254960";
    c.stroke(base.coast);
    c.restore();
  }
  c.translate(x, y);
  c.scale(z, z);
  c.beginPath();
  c.rect(0, 0, 1600, 900);
  c.clip();
  if (city) {
    c.fillStyle = "#eee9d9";
    if (!town || !items.some((o) => o.map === city && o.kind === "城界"))
      c.fillRect(0, 0, 1600, 900);
  } else if (base) c.drawImage(base.canvas, 0, 0, 1600, 900);
  if (!city && !exporting && prefs.terrain) base?.detail?.(c);
  const size = exporting ? 1 : Math.min(2.5, z > 6 ? 1.35 / z : 1 / z ** 0.82);
  c.lineCap = "round";
  c.lineJoin = "round";
  if (!city && base) {
    c.lineWidth = 1.35 * size;
    c.strokeStyle = "#254960";
    c.stroke(base.coast);
    c.lineWidth = 0.85 * size;
    c.strokeStyle = mode === "地貌" ? "#fff9db82" : "#574c53bd";
    c.stroke(base.frontier);
    if (k >= 2.25 && k < 18 && show.国界 && prefs.municipal) {
      c.strokeStyle = mode === "地貌" ? "#fffee6b0" : "#51395b80";
      c.lineWidth = 0.8 / z;
      c.stroke(base.divisions);
    }
  }
  if (show.网格) {
    c.strokeStyle = "#f6fcffaa";
    c.lineWidth = 0.55 * size;
    c.globalAlpha = 0.55;
    for (let x = 0; x < 1600; x += 100)
      line(c, [
        [x, 0],
        [x, 900],
      ]);
    for (let y = 0; y < 900; y += 100)
      line(c, [
        [0, y],
        [1600, y],
      ]);
    c.globalAlpha = 1;
  }
  const local = items.filter((i) => i.map === city && !isBrush(i));
  if (!city)
    for (const o of local) {
      if (
        o.kind !== "分区" ||
        !o.points ||
        (!(prefs.boundaries && shown(o, k)) && o.id !== selection)
      )
        continue;
      c.save();
      polygon(c, o.points);
      c.fillStyle = o.color || "#866eca";
      c.globalAlpha = o.id === selection ? 0.27 : 0.1;
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = o.id === selection ? "#026354" : "#493953";
      c.lineWidth = (o.id === selection ? 2.6 : 1.25) / z;
      c.setLineDash([6 / z, 4 / z]);
      c.stroke();
      if (o.id === selection)
        for (const p of o.points) {
          c.beginPath();
          c.arc(...p, 3 / z, 0, 7);
          c.fillStyle = "white";
          c.fill();
        }
      c.restore();
    }
  if (city)
    districts(
      c,
      local,
      z,
      show.地名,
      selection,
      prefs,
      show.道路,
      show.河流,
      !!town,
      ghost,
    );
  for (const o of local) {
    if (!shown(o, k) && o.id !== selection) continue;
    if (area(o) || !o.points || !(o.kind === "河流" ? show.河流 : show.道路))
      continue;
    if (city && ["道路", "河流"].includes(o.kind) && o.id !== selection)
      continue;
    c.strokeStyle =
      o.id === selection
        ? "#ffe460"
        : o.color ||
          (o.kind === "河流"
            ? "#328ca6"
            : o.kind === "航线"
              ? "#fff5cf"
              : city
                ? "#fff4d3"
                : "#7355418c");
    c.lineWidth = (o.width || 2) * Math.min(size, 1.4);
    if (o.grade === 1 && o.id !== selection) c.strokeStyle = "#a0542c";
    if (o.grade === -1) c.setLineDash([5 * size, 4 * size]);
    if (o.kind === "航线") c.setLineDash([8, 6]);
    if (o.kind === "道路") {
      c.beginPath();
      for (const p of o.points) c.lineTo(...p);
      c.stroke();
    } else line(c, o.points);
    c.setLineDash([]);
    if (o.id === selection) {
      c.fillStyle = "#0f504b";
      for (const [x, y] of o.points) {
        c.beginPath();
        c.arc(x, y, 2.7 * size, 0, 7);
        c.fill();
      }
    }
  }
  if (!city && show.城镇 && k >= 2.25)
    cityDetail(c, items, z, prefs, show.地名, show.道路, show.遗迹, show.河流);
  const boxes: number[][] = [];
  function label(
    text: string,
    x: number,
    y: number,
    font: number,
    major = false,
    force = false,
  ) {
    c.font =
      (major ? "bold " : "500 ") +
      (font * size * prefs.labels) / 100 +
      'px "Source Han Serif SC","SimSun","Microsoft YaHei",serif';
    const w = c.measureText(text).width / 2 + 4 * size,
      h = font * size * 0.64;
    if (
      !force &&
      boxes.some(
        ([a, b, u, v]) => Math.abs(a - x) < u + w && Math.abs(b - y) < v + h,
      )
    )
      return;
    boxes.push([x, y, w, h]);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.strokeStyle = "#fff6dcd9";
    c.lineWidth = (major ? 3.2 : 2.6) * size;
    c.fillStyle = major ? "#303134" : "#252f37";
    c.strokeText(text, x, y);
    c.fillText(text, x, y);
  }
  if (show.地名 && !city && k < 1.4)
    for (const o of local)
      if (o.kind === "大陆") label(o.name, o.x, o.y, 27, true);
  if (show.地名 && !city && k >= 1.4)
    for (const o of local)
      if (o.kind === "国家" && (k < 4 || exporting))
        label(
          o.name,
          o.x,
          o.y - (k >= 2.25 ? 24 * size : 0),
          mode === "地貌" ? 15 : 20,
          true,
          o.id === selection,
        );
  for (const o of local) {
    if (!shown(o, k) && o.id !== selection) continue;
    if (!city && o.kind === "分区" && show.地名 && prefs.boundaries && k < 13)
      label(o.name, o.x, o.y, 14, true);
    if (o.points || o.footprint || o.kind === "大陆") continue;
    if (
      settlement(o) &&
      z >= detailAt(o, prefs.detail) &&
      items.some((i) => i.map === o.id && area(i))
    ) {
      if (show.城镇 && show.地名 && z < (o.kind === "村镇" ? 70 : 30))
        label(
          o.name,
          o.x,
          o.y - ((o.kind === "村镇" ? 5 : 14) * (o.urban?.size ?? 100)) / 100,
          14,
          true,
        );
      continue;
    }
    const selected = o.id === selection;
    if (selected) {
      c.beginPath();
      c.arc(o.x, o.y, 12 * size, 0, 7);
      c.strokeStyle = "#fff";
      c.lineWidth = 4 * size;
      c.stroke();
      c.strokeStyle = "#17746e";
      c.lineWidth = 2 * size;
      c.stroke();
    }
    if (o.kind === "国家") continue;
    const town = ["城市", "村镇", "港口"].includes(o.kind);
    if (!selected && !(town ? show.城镇 : show.遗迹)) continue;
    const big = o.kind === "城市",
      tiny = o.kind === "村镇";
    if (o.kind === "建筑") symbol(c, o, size);
    else if (town && o.kind !== "港口") {
      c.beginPath();
      c.arc(o.x, o.y, (big ? 4.5 : 2.4) * size, 0, 7);
      c.fillStyle = o.color || (big ? "#fbe9ab" : "#fff5dc");
      c.fill();
      c.lineWidth = 1.5 * size;
      c.strokeStyle = "#333b40";
      c.stroke();
    } else if (o.kind !== "地名") {
      marker(
        c,
        o.kind,
        o.x,
        o.y,
        Math.min(0.96, Math.max(0.65, k / 9)) / z,
        o.color,
      );
    }
    if (
      show.地名 &&
      ((o.kind !== "遗迹" && o.kind !== "神殿") || k >= 6 || city || selected)
    )
      label(
        o.name,
        o.x,
        o.y +
          (o.kind === "建筑" ? 22 : town && o.kind !== "港口" ? 13 : 19) * size,
        big ? 13 : 11,
        false,
        selected,
      );
  }
  c.restore();
}
