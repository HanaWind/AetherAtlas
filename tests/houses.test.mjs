import test from "node:test";
import assert from "node:assert/strict";
import { make, validate, defaults } from "../src/world.ts";
import {
  homes,
  row,
  changeLot,
  containsHouse,
  resize,
  corner,
  frontage,
} from "../src/houses.ts";
import { citySvg } from "../src/gazetteer.ts";
const town = make("城市", 400, 200);
const road = {
  ...make("道路", 100, 100, town.id, town.id),
  points: [
    [100, 100],
    [300, 100],
  ],
  width: 6,
  frontage,
};
const world = {
  schema_version: "0.2",
  settings: defaults,
  id: "world",
  items: [town, road],
};
test("密集笔迹与直线生成相同门牌，按方向布置", () => {
  const dense = {
    ...road,
    points: Array.from({ length: 201 }, (_, i) => [100 + i, 100]),
  };
  assert.deepEqual(row(dense), row(road));
  const left = row({ ...dense, frontage: { ...frontage, side: "左侧" } });
  assert.ok(left.length && left.every((o) => o.y < 100));
  assert.equal(
    row({ ...road, frontage: { ...frontage, side: "关闭" } }).length,
    0,
  );
});
test("单栋修改、删除与保存重开不重复生成", () => {
  const h = homes(world.items)[0];
  const items = changeLot(world.items, h, {
    name: "远帆书屋",
    x: 357,
    entity_id: "book",
  });
  const restored = validate(JSON.parse(JSON.stringify({ ...world, items })));
  assert.equal(homes(restored.items).filter((o) => o.id === h.id).length, 1);
  assert.equal(restored.items.at(-1).x, 357);
  assert.equal(
    homes(changeLot(restored.items, items.at(-1))).some((o) => o.id === h.id),
    false,
  );
  assert.equal(
    homes(changeLot(world.items, h)).some((o) => o.id === h.id),
    false,
  );
  assert.equal(world.items.length, 2);
  const svg = citySvg(restored, town.id);
  assert.ok(svg.includes('<g id="houses"><rect'));
  assert.ok(svg.includes("远帆书屋"));
  assert.throws(() =>
    validate({
      ...world,
      items: [town, { ...road, frontage: { ...frontage, spacing: 0 } }],
    }),
  );
});
test("精确旋转命中与固定对角缩放", () => {
  const o = { x: 30, y: 20, footprint: { front: 20, depth: 10, angle: 90 } };
  assert.ok(containsHouse(o, 30, 29));
  assert.ok(!containsHouse(o, 39, 20));
  const anchor = corner(o, [35, 30], 4);
  assert.deepEqual(anchor, [25, 10]);
  const changed = resize(o, anchor, [40, 40]);
  assert.equal(changed.footprint.front, 30);
  assert.ok(Math.abs(changed.footprint.depth - 15) < 1e-6);
});
test("自动房屋避让手绘建筑与穿街河道", () => {
  const h = row(road)[0];
  const river = {
    ...road,
    id: "r",
    kind: "河流",
    width: 14,
    points: [
      [190, 0],
      [190, 220],
    ],
  };
  const manual = { ...h, id: "manual" };
  const placed = homes([road, river, manual]);
  assert.ok(!placed.some((o) => o.id === h.id));
  assert.ok(placed.some((o) => o.id === manual.id));
  assert.ok(placed.every((o) => Math.abs(o.x - 190) >= 13));
});
