import type { Item } from "./world";
export const settlement = (o: Item) => o.kind === "城市" || o.kind === "村镇";
export const detailAt = (o: Item, threshold: number) =>
  (threshold / 100) * (o.kind === "村镇" ? 2.8 : 1);
export const relativeZoom = (z: number, w: number, h: number) =>
  z / Math.max(0.01, Math.min(w / 1600, h / 900));
export const levelName = (k: number) =>
  k < 1.4
    ? "大陆"
    : k < 2.25
      ? "国家"
      : k < 3.8
        ? "城市"
        : k < 6
          ? "村镇"
          : k < 15
            ? "城区"
            : k < 55
              ? "街区"
              : "近景";
export function shown(o: Item, k: number) {
  if (o.map) return true;
  switch (o.kind) {
    case "大陆":
      return k < 1.4;
    case "国家":
      return k >= 1.4 && k < 4;
    case "城市":
      return k >= 2.25;
    case "分区":
      return k >= 2.25;
    case "村镇":
    case "港口":
      return k >= 3.8;
    case "河流":
      return k >= 1.4;
    case "道路":
    case "航线":
      return k >= (o.subtype === "支路" ? 5 : 2.25);
    default:
      return k >= 5;
  }
}
export const ocean = Array.from({ length: 128 }, (_, i) => {
  const stops = [
    [0, 15, 48, 86],
    [37, 24, 77, 122],
    [76, 30, 117, 159],
    [106, 56, 159, 186],
    [121, 108, 199, 201],
    [128, 177, 225, 206],
  ];
  const j = stops.findIndex((p) => p[0] > i),
    a = stops[j - 1],
    b = stops[j];
  return [1, 2, 3].map(
    (k) => a[k] + ((b[k] - a[k]) * (i - a[0])) / (b[0] - a[0]),
  );
});
