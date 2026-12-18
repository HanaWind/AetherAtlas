const paths: Record<string, string> = {
  遗迹: "M-8 7H8M-6 5V-4H-3V5M2 5V-1L5-3V5M-7-6L-1-8L1-6Z",
  神殿: "M-8-3L0-8L8-3ZM-6 0V5M-2 0V5M2 0V5M6 0V5M-8 7H8",
  山峰: "M-8 6L-2-7L1-1L4-4L9 6ZM-5 0L-2 1L0-2",
  森林: "M0-8L-6 0H-3L-8 5H8L3 0H6ZM0 5V8",
  港口: "M0-3V7M-5-1H5M-7 1Q-6 7 0 7Q6 7 7 1M-2-5A2 2 0 1 0 2-5A2 2 0 1 0-2-5",
};
const cache = new Map<string, Path2D>();
export function marker(
  c: CanvasRenderingContext2D,
  kind: string,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  if (!cache.has(kind))
    cache.set(kind, new Path2D(paths[kind] || "M-4 8V-8L6-5L-4 0"));
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.beginPath();
  c.arc(0, 0, 12, 0, 7);
  c.fillStyle =
    color ||
    (
      {
        遗迹: "#81502f",
        神殿: "#625187",
        山峰: "#495366",
        森林: "#276244",
        港口: "#175875",
      } as Record<string, string>
    )[kind] ||
    "#654334";
  c.fill();
  c.strokeStyle = "#fff2cf";
  c.lineWidth = 1.5;
  c.stroke();
  c.stroke(cache.get(kind)!);
  c.restore();
}
