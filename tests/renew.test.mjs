import test from "node:test";
import assert from "node:assert/strict";
import { make, defaults, validate } from "../src/world.ts";
import { renew, applyRenewal } from "../src/renew.ts";
import { bindings, citySvg } from "../src/gazetteer.ts";
const town = make("城市", 300, 200),
  id = town.id;
const road = (y, props = {}) => ({
  ...make("道路", 300, y, id, id),
  points: [
    [100, y],
    [500, y],
  ],
  subtype: "支路",
  ...props,
});
const box = [70, 60, 520, 450];
test("局部更新保持锁定、手绘、词条、建筑及框外对象", () => {
  const lanes = [
    road(100, { locked: true, generated: true }),
    road(200),
    road(300, { generated: true, entity_id: "market" }),
    road(400, { generated: true }),
    road(550, { generated: true }),
  ];
  const items = [
    town,
    ...lanes,
    { ...make("建筑", 270, 150, id, id), locked: true, entity_id: "pier" },
  ];
  const world = { schema_version: "0.2", id: "one", items, settings: defaults };
  const before = JSON.stringify(world);
  const proposal = renew(items, id, box, 9, 5);
  assert.equal(JSON.stringify(world), before);
  assert.equal(proposal.changed.length, 1);
  assert.ok(proposal.added.length > 0);
  const updated = applyRenewal(items, proposal);
  for (const i of [0, 1, 2, 3, 5, 6]) assert.equal(items[i], updated[i]);
  assert.deepEqual(updated[4].points[0], items[4].points[0]);
  assert.deepEqual(updated[4].points.at(-1), items[4].points.at(-1));
  for (const o of proposal.added)
    for (const [x, y] of o.points)
      assert.ok(x >= 70 && x <= 520 && y >= 60 && y <= 450);
  const reloaded = validate(
    JSON.parse(JSON.stringify({ ...world, items: updated })),
  );
  assert.equal(bindings(reloaded), bindings(world));
  assert.equal(reloaded.items[1].locked, true);
  assert.equal(citySvg(world, id).includes(proposal.added[0].id), false);
  assert.ok(citySvg(reloaded, id).includes(proposal.added[0].id));
});
test("不跨河连路，不改写已有路口或来源未知的旧支路", () => {
  const water = { ...road(150), kind: "河流", width: 15 };
  assert.equal(
    renew([road(100), road(200), water], id, box, 1, 5).added.length,
    0,
  );
  const cross = {
    ...road(100),
    points: [
      [230, 100],
      [230, 300],
    ],
  };
  const items = [road(200, { generated: true }), cross, road(380)];
  assert.equal(renew(items, id, box, 3, 5).changed.length, 0);
  assert.equal(renew(items, id, [700, 0, 850, 500], 3, 5).added.length, 0);
});
