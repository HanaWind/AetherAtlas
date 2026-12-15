import { test } from "node:test";
import assert from "node:assert/strict";
import { terrainTiles, biome } from "../src/terrainDetail.ts";
test("snow and wetland thresholds", () => {
  assert.equal(biome(205, 145), 5);
  assert.equal(biome(205.6, 145), 6);
  assert.equal(biome(80, 166), 1);
});
test("painted boundary stays sharp and visible tiles are reused", () => {
  let data,
    count = 0;
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({
        createImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }),
        putImageData: (img) => {
          count++;
          data = img.data;
        },
      }),
    }),
  };
  try {
    const draw = terrainTiles(
      2,
      1,
      new Uint16Array([10, 2]),
      new Uint8ClampedArray([250, 0, 0, 255, 0, 150, 0, 255]),
      new Uint8Array(8),
    );
    const ctx = {
      canvas: { width: 16, height: 8 },
      save() {},
      restore() {},
      getTransform: () => ({ a: 16, e: 0, f: 0 }),
      drawImage() {},
    };
    draw(ctx);
    draw(ctx);
    assert.equal(count, 1);
    assert.deepEqual([...data.slice(28, 36)], [250, 0, 0, 255, 0, 150, 0, 255]);
  } finally {
    delete globalThis.document;
  }
});
