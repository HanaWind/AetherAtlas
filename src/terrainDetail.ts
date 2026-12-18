// Class numbers match the cartographic palette. Interpolate continuous
// fields before classifying, keeping painted masks as explicit overrides.
export function biome(h: number, wet: number) {
  return h >= 205.5
    ? 6
    : h >= 166.5
      ? 5
      : h >= 143.5
        ? 4
        : wet < 68.5
          ? 7
          : wet < 99.5
            ? 3
            : wet < 133.5
              ? 2
              : wet < 164.5
                ? 0
                : 1;
}
// Reconstruct categorical edges separately from continuous relief shading.
// Only tiles intersecting the current viewport are rasterized.
export function terrainTiles(
  w: number,
  h: number,
  classes: Uint16Array,
  pixels: Uint8ClampedArray,
  field: Uint8Array,
) {
  const cache = new Map<string, HTMLCanvasElement>();
  const side = 256;
  function tile(tx: number, ty: number, f: number) {
    const key = [tx, ty, f].join("/");
    let tile = cache.get(key);
    if (tile) {
      cache.delete(key);
      cache.set(key, tile);
      return tile;
    }
    tile = document.createElement("canvas");
    tile.width = tile.height = side;
    const ctx = tile.getContext("2d")!,
      img = ctx.createImageData(side, side),
      dst = img.data;
    const ids = new Int32Array(4),
      weights = new Float64Array(4);
    for (let y = 0; y < side; y++) {
      const v = Math.max(0, Math.min(h - 1, (ty * side + y + 0.5) / f - 0.5)),
        b = Math.floor(v),
        dy = v - b;
      for (let x = 0; x < side; x++) {
        const u = Math.max(0, Math.min(w - 1, (tx * side + x + 0.5) / f - 0.5)),
          a = Math.floor(u),
          dx = u - a;
        ids[0] = a + b * w;
        ids[1] = ids[0] + +(a < w - 1);
        ids[2] = ids[0] + (b < h - 1 ? w : 0);
        ids[3] = ids[2] + ids[1] - ids[0];
        weights[0] = (1 - dx) * (1 - dy);
        weights[1] = dx * (1 - dy);
        weights[2] = (1 - dx) * dy;
        weights[3] = dx * dy;
        const first = classes[ids[0]];
        let winner = first;
        if (
          first !== classes[ids[1]] ||
          first !== classes[ids[2]] ||
          first !== classes[ids[3]]
        ) {
          let height = 0,
            humidity = 0,
            natural = true;
          for (let i = 0; i < 4; i++) {
            const id = ids[i];
            if (!classes[id] || classes[id] > 8) {
              natural = false;
              break;
            }
            height += weights[i] * field[4 * id + 1];
            humidity += weights[i] * field[4 * id + 2];
          }
          const target = natural ? biome(height, humidity) + 1 : -1;
          let max = -1;
          for (let j = 0; j < 4; j++) {
            const k = classes[ids[j]];
            let s = 0;
            for (let i = 0; i < 4; i++)
              if (classes[ids[i]] === k) s += weights[i];
            if (k === target && s > 0) {
              winner = k;
              break;
            }
            if (s > max) {
              max = s;
              winner = k;
            }
          }
        }
        let r = 0,
          g = 0,
          bl = 0,
          sum = 0;
        for (let i = 0; i < 4; i++) {
          const p = ids[i];
          if (classes[p] !== winner) continue;
          const m = weights[i];
          sum += m;
          r += pixels[p * 4] * m;
          g += pixels[p * 4 + 1] * m;
          bl += pixels[p * 4 + 2] * m;
        }
        const k = (y * side + x) * 4;
        dst[k] = r / sum;
        dst[k + 1] = g / sum;
        dst[k + 2] = bl / sum;
        dst[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    cache.set(key, tile);
    if (cache.size > 128) cache.delete(cache.keys().next().value!);
    return tile;
  }
  return (ctx: CanvasRenderingContext2D) => {
    const { a, e, f } = ctx.getTransform();
    if (a < 3) return;
    const factor = Math.min(1024, 2 ** Math.ceil(Math.log2(a / 2))),
      span = side / (2 * factor);
    const right = Math.min(w / 2, (ctx.canvas.width - e) / a),
      bottom = Math.min(h / 2, (ctx.canvas.height - f) / a);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let y = Math.max(0, Math.floor(-f / a / span)); y * span < bottom; y++)
      for (
        let x = Math.max(0, Math.floor(-e / a / span));
        x * span < right;
        x++
      )
        ctx.drawImage(tile(x, y, factor), x * span, y * span, span, span);
    ctx.restore();
  };
}
