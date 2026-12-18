import { detailAt, settlement } from "./levels";
import { marker } from "./markers";
import { townScale } from "./navigation";
import { homes } from "./houses";
import type { Preferences } from "./desktop";
import { type Item, type P, buildings } from "./world";
type C = CanvasRenderingContext2D;
const shapes = [
  "M-8 0L0 -7L8 0M-6 -1V7H6V-1M-2 7V2H2V7",
  "M-8 -1L-6 -6H6L8 -1Q6 3 4 -1Q2 3 0 -1Q-2 3 -4 -1Q-6 3 -8 -1M-6 2V7H6V2",
  "M-7 7V-3L-1 0V-4L4 -1V-7H7V7ZM-4 4H-3M1 4H2",
  "M-8 -6V7H8V-6M-8 -3H-4V-7H-1V-3H2V-7H5V-3H8M-2 7V3A2 2 0 0 1 2 3V7",
  "M-8 -2L0 -7L8 -2ZM-6 0V5M-2 0V5M2 0V5M6 0V5M-8 7H8",
  "M0 -8L-6 0H-3L-7 5H7L3 0H6ZM0 5V8",
  "M0 -3V7M-4 -1H4M-7 1Q-6 7 0 7Q6 7 7 1M-2 -5A2 2 0 1 0 2 -5A2 2 0 1 0 -2 -5",
  "M-8 -3L0 -7L8 -3L0 1ZM-5 0V5Q0 8 5 5V0M8 -3V4",
  "M-2 -7H2V-2H7V2H2V7H-2V2H-7V-2H-2Z",
  "M-7 -5V7M7 7V0H-7M-7 4H7M-5 -2H-3M0 -3H6V0",
].map((p) => new Path2D(p));
export function symbol(c: C, o: Item, size: number) {
  c.save();
  c.translate(o.x, o.y);
  c.scale(size, size);
  c.beginPath();
  c.arc(0, 0, 12, 0, 7);
  c.fillStyle = o.color || "#263d49";
  c.fill();
  c.strokeStyle = "#fff6db";
  c.lineWidth = 1.6;
  c.stroke();
  c.stroke(shapes[buildings.indexOf(o.subtype || "")] || shapes[0]);
  c.restore();
}
export function polygon(c: C, p: P[]) {
  c.beginPath();
  c.moveTo(...p[0]);
  for (const xy of p.slice(1)) c.lineTo(...xy);
  c.closePath();
}
export const area = (o: Item) => o.kind === "城界" || o.kind === "分区";

function street(c: C, o: Item, scale: number, prefs: Preferences) {
  if (
    (o.subtype === "支路" && scale < 0.42) ||
    (o.subtype === "次干道" && scale < 0.22)
  )
    return;
  const pts = o.points!,
    road = o.kind === "道路";
  const width = Math.max(o.width || 3, 1.15 / scale);
  c.beginPath();
  for (const p of pts) c.lineTo(...p);
  if (o.grade === -1) c.setLineDash([6 / scale, 4 / scale]);
  c.strokeStyle = o.grade === 1 ? "#734930" : road ? "#766d6088" : "#4c93ae";
  c.lineWidth = width + 1.5 / scale;
  c.stroke();
  c.strokeStyle =
    o.color ||
    (road ? ((o.width || 0) >= 9 ? "#ffe6a8" : "#fffdf5") : "#87cadd");
  c.lineWidth = width;
  c.stroke();
  c.setLineDash([]);
  if (road && width >= 9 && scale > 2.5) {
    c.save();
    c.setLineDash([4, 3]);
    c.lineWidth = 1 / scale;
    c.strokeStyle = "#ae884d";
    c.stroke();
    c.restore();
  }
  if (
    road &&
    prefs.streetNames &&
    scale >= (o.subtype === "支路" ? 2.2 : 1.05)
  ) {
    const [x, y] = pts[0],
      [u, v] = pts.at(-1)!;
    if (Math.hypot(u - x, v - y) * scale < o.name.length * 16) return;
    c.save();
    const mid = Math.floor((pts.length - 1) / 2),
      p = pts[mid],
      q = pts[mid + 1];
    c.translate((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    c.rotate(Math.atan((q[1] - p[1]) / (q[0] - p[0] || 0.001)));
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = (11 * prefs.labels) / 100 / scale + "px sans-serif";
    c.lineWidth = 3 / scale;
    c.strokeStyle = "#fff9e8";
    c.fillStyle = "#625445";
    c.strokeText(o.name, 0, 0);
    c.fillText(o.name, 0, 0);
    c.restore();
  }
}

export function roof(
  c: C,
  h: Pick<Item, "x" | "y" | "footprint" | "color">,
  scale: number,
  selected = false,
) {
  if (!h.footprint) return;
  const { front: w, depth: d, angle } = h.footprint;
  c.save();
  c.translate(h.x, h.y);
  c.rotate((angle * Math.PI) / 180);
  if (scale >= 1.1) {
    c.fillStyle = "#46372438";
    c.fillRect(-w / 2 + 1, -d / 2 + 1, w, d);
  }
  c.fillStyle = h.color || "#d8c7af";
  c.fillRect(-w / 2, -d / 2, w, d);
  if (scale >= 1.5) {
    c.fillStyle = "#55392a25";
    c.fillRect(-w / 2, 0, w, d / 2);
    c.beginPath();
    c.moveTo(-w / 2, 0);
    c.lineTo(w / 2, 0);
    c.strokeStyle = "#fff7dfaa";
    c.lineWidth = 0.85 / scale;
    c.stroke();
  }
  c.strokeStyle = selected ? "#007974" : "#765d4999";
  c.lineWidth = (selected ? 2.5 : 0.75) / scale;
  c.strokeRect(-w / 2, -d / 2, w, d);
  if (selected && Math.min(w, d) * scale >= 17) {
    c.fillStyle = "#fff";
    for (const x of [-w / 2, w / 2])
      for (const y of [-d / 2, d / 2]) {
        c.beginPath();
        c.arc(x, y, 3.5 / scale, 0, 7);
        c.fill();
        c.stroke();
      }
  }
  c.restore();
}
export type CityGhost = {
  parts: Item[];
  opacity: number;
  sketch?: ImageBitmap;
  align: { x: number; y: number; scale: number; angle: number };
};
export function districts(
  c: C,
  objects: Item[],
  scale: number,
  names: boolean,
  selection: string,
  prefs: Preferences,
  roads: boolean,
  rivers: boolean,
  compact = false,
  ghost?: CityGhost,
) {
  const list = objects.filter(area);
  c.save();
  if (compact) {
    const wall = list.find((o) => o.kind === "城界");
    if (wall?.points) {
      polygon(c, wall.points);
      c.fillStyle = "#eee9d9";
      c.fill();
    }
  }
  for (const o of list) {
    if (!o.points || o.kind === "城界") continue;
    if (prefs.tint || o.id === selection || o.subtype === "园林") {
      polygon(c, o.points);
      const alpha = c.globalAlpha;
      c.globalAlpha *= o.id === selection ? 0.34 : 0.18;
      c.fillStyle = o.color || "#76b19d";
      c.fill();
      c.globalAlpha = alpha;
    }
  }
  if (ghost) {
    c.save();
    c.globalAlpha = ghost.opacity;
    c.lineJoin = "round";
    if (ghost.sketch) {
      const { x, y, scale, angle } = ghost.align,
        bitmap = ghost.sketch;
      const k =
        (Math.min(1600 / bitmap.width, 900 / bitmap.height) * scale) / 100;
      c.save();
      c.translate(800 + x, 450 + y);
      c.rotate((angle * Math.PI) / 180);
      c.scale(k, k);
      c.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      c.restore();
    }
    for (const o of ghost.parts) {
      if (!o.points || o.kind === "分区") continue;
      c.beginPath();
      for (const p of o.points) c.lineTo(...p);
      if (o.kind === "城界") c.closePath();
      c.strokeStyle =
        o.kind === "河流"
          ? "#0583ce"
          : o.kind === "城界"
            ? "#5a3988"
            : "#0b6980";
      c.lineWidth = Math.max(1.5 / scale, (o.width || 3) * 0.75);
      c.setLineDash(o.kind === "城界" ? [9 / scale, 5 / scale] : []);
      c.stroke();
    }
    c.restore();
  }
  const houses =
    (prefs.footprints && scale >= prefs.houseZoom / 100) || selection
      ? homes(objects)
      : [];
  const visible = (h: Item) => {
    const m = screen.a * 80,
      x = h.x * screen.a + screen.e,
      y = h.y * screen.d + screen.f;
    return (
      x >= -m && y >= -m && x <= c.canvas.width + m && y <= c.canvas.height + m
    );
  };
  const screen = c.getTransform();
  if (prefs.footprints && scale >= prefs.houseZoom / 100) {
    c.save();
    c.globalAlpha *= Math.min(1, 0.35 + (scale - prefs.houseZoom / 100) * 4);
    for (const h of houses) if (visible(h)) roof(c, h, scale);
    c.restore();
  }
  for (const o of [...objects].sort(
    (a, b) =>
      (a.grade || 0) - (b.grade || 0) ||
      Number(b.subtype === "支路") - Number(a.subtype === "支路"),
  ))
    if (
      o.points &&
      ((roads && o.kind === "道路") || (rivers && o.kind === "河流"))
    )
      street(c, o, scale, {
        ...prefs,
        streetNames: names && prefs.streetNames,
      });
  for (const o of list) {
    if (!o.points || (!prefs.boundaries && o.id !== selection)) continue;
    const wall = o.kind === "城界";
    polygon(c, o.points);
    c.lineWidth = (o.id === selection ? 2.5 : wall ? 1.65 : 1) / scale;
    c.strokeStyle =
      o.id === selection ? "#007870" : wall ? "#473e61" : "#694f77c9";
    c.setLineDash((wall ? [11, 4, 2, 4] : [5, 4]).map((n) => n / scale));
    c.stroke();
    c.setLineDash([]);
    if (o.id === selection)
      for (const p of o.points) {
        c.beginPath();
        c.arc(...p, 4 / scale, 0, 7);
        c.fillStyle = "white";
        c.fill();
        c.stroke();
      }
  }
  if (names && scale >= 0.29 && scale < 3.5)
    for (const o of list)
      if (o.kind === "分区") {
        const f = (13 * prefs.labels) / 100 / scale;
        c.font = "bold " + f + "px sans-serif";
        c.textAlign = "center";
        c.lineWidth = f * 0.26;
        c.strokeStyle = "#fffaf1";
        c.fillStyle = "#524458";
        c.strokeText(o.name, o.x, o.y - 1.6 * f);
        c.fillText(o.name, o.x, o.y - 1.6 * f);
      }
  for (const o of objects)
    if (
      o.footprint &&
      visible(o) &&
      names &&
      prefs.footprints &&
      scale >= 3 &&
      o.footprint.front * scale > o.name.length * 11
    ) {
      c.font = 10 / scale + "px sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 2 / scale;
      c.strokeStyle = "#fff9e1";
      c.fillStyle = "#493e34";
      c.strokeText(o.name, o.x, o.y);
      c.fillText(o.name, o.x, o.y);
    }
  const picked = houses.find((h) => h.id === selection);
  if (picked) roof(c, picked, scale, true);
  c.restore();
}
export function cityDetail(
  c: C,
  all: Item[],
  scale: number,
  prefs: Preferences,
  names: boolean,
  roads: boolean,
  icons: boolean,
  rivers: boolean,
) {
  if (scale < prefs.detail / 100) return;

  const screen = c.getTransform();
  for (const town of all)
    if (settlement(town) && scale >= detailAt(town, prefs.detail)) {
      const k = townScale(town);
      const point = screen.transformPoint(new DOMPoint(town.x, town.y));
      const margin = screen.a * (k * 830);
      if (
        point.x < -margin ||
        point.y < -margin ||
        point.x > c.canvas.width + margin ||
        point.y > c.canvas.height + margin
      )
        continue;
      const parts = all.filter((o) => o.map === town.id);
      if (!parts.length) continue;
      c.save();
      c.globalAlpha = Math.min(
        1,
        (scale - detailAt(town, prefs.detail)) / 0.85 + 0.25,
      );
      c.translate(town.x, town.y);
      c.scale(k, k);
      c.translate(-800, -450);
      const s = scale * k;
      districts(c, parts, s, names, "", prefs, roads, rivers, true);
      c.globalAlpha = Math.min(
        1,
        Math.max(0, (scale - detailAt(town, prefs.buildingZoom)) / 2 + 0.3),
      );
      if (icons && scale >= detailAt(town, prefs.buildingZoom))
        for (const o of parts) {
          if (o.points || o.footprint) continue;
          if (o.kind === "建筑") symbol(c, o, 0.79 / s);
          else if (o.kind !== "地名") {
            marker(c, o.kind, o.x, o.y, 0.85 / s, o.color);
          }
          if (names && s >= 0.58) {
            c.font = (12 * prefs.labels) / 100 / s + "px sans-serif";
            c.textAlign = "center";
            c.lineWidth = 3 / s;
            c.strokeStyle = "#fff9ea";
            c.fillStyle = "#293943";
            c.strokeText(o.name, o.x, o.y + 23 / s);
            c.fillText(o.name, o.x, o.y + 23 / s);
          }
        }
      c.restore();
    }
}
