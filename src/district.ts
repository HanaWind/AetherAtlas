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
export function districts(
  c: C,
  objects: Item[],
  scale: number,
  names: boolean,
  selection: string,
  compact = false,
) {
  const list = objects.filter(area);
  for (const o of list) {
    if (!o.points) continue;
    polygon(c, o.points);
    const wall = o.kind === "城界";
    if (!wall) {
      c.fillStyle = o.color || "#deb892";
      c.globalAlpha = 0.85;
      c.fill();
      c.globalAlpha = 1;
      if (!compact) {
        c.save();
        c.clip();
        c.fillStyle = "#51463622";
        for (let x = o.x - 300; x < o.x + 300; x += 42)
          for (let y = o.y - 240; y < o.y + 240; y += 34) {
            if (o.subtype === "园林") {
              c.beginPath();
              c.arc(x, y, 9, 0, 7);
              c.fill();
            } else c.fillRect(x, y, 32, 25);
          }
        c.restore();
        polygon(c, o.points);
      }
    }
    c.strokeStyle =
      o.id === selection ? "#005d68" : wall ? "#2d4850" : "#674f43";
    c.lineWidth = compact ? (wall ? 1.8 : 1) / scale : o.width || 2;
    if (!wall) c.setLineDash([8, 5]);
    c.stroke();
    c.setLineDash([]);
    if (o.id === selection)
      for (const xy of o.points) {
        c.beginPath();
        c.arc(...xy, 5 / scale, 0, 7);
        c.fillStyle = "#fff";
        c.fill();
        c.stroke();
      }
  }
  if (names)
    for (const o of list)
      if (o.kind === "分区") {
        const f = compact ? Math.min(40, 10 / scale) : Math.min(36, 14 / scale);
        c.font = "bold " + f + 'px "Microsoft YaHei"';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = f * 0.22;
        c.strokeStyle = "#fff6da";
        c.fillStyle = "#4a3831";
        c.strokeText(o.name, o.x, o.y - f * 2);
        c.fillText(o.name, o.x, o.y - f * 2);
      }
}
export function cityDetail(
  c: C,
  all: Item[],
  scale: number,
  threshold: number,
  names: boolean,
  roads: boolean,
  icons: boolean,
  rivers: boolean,
) {
  if (scale < threshold) return;
  const k = 0.029;
  const screen = c.getTransform();
  for (const town of all)
    if (town.kind === "城市") {
      const point = screen.transformPoint(new DOMPoint(town.x, town.y));
      const margin = screen.a * 26;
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
      c.translate(town.x, town.y);
      c.scale(k, k);
      c.translate(-800, -450);
      districts(c, parts, scale * k, names && scale >= 9, "", true);
      if (roads || rivers)
        for (const o of parts)
          if (
            ((o.kind === "道路" && roads) || (o.kind === "河流" && rivers)) &&
            o.points
          ) {
            c.beginPath();
            for (const xy of o.points) c.lineTo(...xy);
            c.strokeStyle =
              o.color || (o.kind === "河流" ? "#328ca6" : "#fff4ce");
            c.lineWidth = Math.max(o.width || 1, 1 / (scale * k));
            c.stroke();
          }
      if (icons && scale >= 12)
        for (const o of parts)
          if (o.kind === "建筑") symbol(c, o, 0.68 / (scale * k));
      c.restore();
    }
}
