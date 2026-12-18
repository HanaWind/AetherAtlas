import type { Item } from "./world";
type View = { x: number; y: number; z: number };
export const townScale = (town: Item) =>
  ((town.kind === "村镇" ? 0.0105 : 0.029) * (town.urban?.size ?? 100)) / 100;
export function localCamera(v: View, town: Item) {
  const z = v.z * townScale(town);
  return {
    x: v.x + town.x * v.z - 800 * z,
    y: v.y + town.y * v.z - 450 * z,
    z,
  };
}
export function worldCamera(v: View, town: Item) {
  const z = v.z / townScale(town);
  return {
    x: v.x + 800 * v.z - town.x * z,
    y: v.y + 450 * v.z - town.y * z,
    z,
  };
}
export function zoomAt(v: View, z: number, x: number, y: number) {
  return { x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z, z };
}
