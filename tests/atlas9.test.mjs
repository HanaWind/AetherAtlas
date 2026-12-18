import test from "node:test";
import assert from "node:assert/strict";
import { connections, moveJunction, editVertex } from "../src/roads.ts";
import {
  landRoute,
  index,
  defaults,
  make,
  validate,
  cityPlan,
  generate,
  W,
  H,
} from "../src/world.ts";
import { shown, ocean } from "../src/levels.ts";
const a = {
  ...make("道路", 100, 200),
  points: [
    [100, 200],
    [500, 200],
  ],
};
const b = {
  ...make("道路", 300, 100),
  points: [
    [300, 100],
    [300, 400],
  ],
};
test("junctions move together and respect locks, levels and local maps", () => {
  const { junctions, open, rivers } = connections(a, [
    a,
    b,
    { ...b, map: "local" },
    { ...b, kind: "河流" },
  ]);
  assert.equal(junctions.length, 1);
  assert.equal(open.length, 2);
  assert.deepEqual(rivers, [[300, 200]]);
  const target = [340, 210];
  const moved = moveJunction([a, b], junctions[0], target);
  assert.deepEqual(
    moved.map((o) => o.points[1]),
    [target, target],
  );
  assert.equal(connections(moved[0], moved).junctions.length, 1);
  const locked = [a, { ...b, locked: true }];
  assert.equal(
    moveJunction(locked, connections(a, locked).junctions[0], target),
    locked,
  );
  assert.equal(connections(a, [{ ...b, grade: 1 }]).junctions.length, 0);
  assert.equal(
    connections(a, [
      {
        ...b,
        grade: 1,
        points: [
          [500, 200],
          [600, 200],
        ],
      },
    ]).open.length,
    1,
  );
});
test("insert projects onto road and removal preserves a segment", () => {
  const next = { ...a, ...editVertex(a, [290, 202], "insert", 4) };
  assert.deepEqual(next.points[1], [290, 200]);
  assert.deepEqual(editVertex(next, [290, 200], "remove", 4).points, a.points);
  assert.equal(editVertex(a, a.points[0], "remove", 4), undefined);
});
test("settlement plans and new world survive JSON roundtrip", () => {
  const v = make("村镇", 200, 300);
  for (const [plan, count] of [
    ["沿街村", 2],
    ["集市镇", 4],
    ["空白", 0],
  ]) {
    const items = cityPlan({ ...v, plan });
    assert.equal(items.filter((o) => o.kind === "分区").length, count);
    assert.ok(items.every((o) => o.map === v.id));
  }
  const world = generate(
    { ...defaults, rivers: 0 },
    new Uint8Array(W * H * 4).fill(170),
  );
  assert.ok(world.items.some((o) => o.kind === "村镇" && o.urban));
  assert.ok(world.items.every((o) => o.name && !o.name.includes("undefined")));
  world.items.push({ ...a, grade: 1 });
  validate(JSON.parse(JSON.stringify(world)));
});
test("progressive labels and shallow sea brightness", () => {
  const kinds = ["大陆", "国家", "城市", "村镇", "遗迹"];
  const visible = (k) => kinds.filter((kind) => shown({ kind }, k));
  assert.deepEqual(visible(1), ["大陆"]);
  assert.deepEqual(visible(2), ["国家"]);
  assert.deepEqual(visible(3), ["国家", "城市"]);
  assert.deepEqual(visible(4), ["城市", "村镇"]);
  assert.deepEqual(visible(6), kinds.slice(2));
  assert.ok(ocean.slice(1).every((c, i) => c[1] > ocean[i][1]));
});

test("roads detour around a bay and skip disconnected islands", () => {
  const field = new Uint8Array(W * H * 4).fill(150);
  for (let y = 0; y < 60; y += 0.5)
    for (let x = 40; x < 60; x += 0.5) field[index(x, y) * 4] = 0;
  const path = landRoute([20, 40], [80, 40], field);
  assert.ok(path.some((p) => p[1] >= 60));
  assert.deepEqual(path.at(-1), [80, 40]);
  for (let y = 60; y < H / 2; y += 0.5)
    for (let x = 40; x < 60; x += 0.5) field[index(x, y) * 4] = 0;
  assert.equal(landRoute([20, 40], [80, 40], field), undefined);
});
