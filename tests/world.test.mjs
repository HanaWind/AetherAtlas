import test from "node:test";
import assert from "node:assert/strict";
import {
  cityPlan,
  plans,
  make,
  inside,
  validate,
  defaults,
  buildings,
} from "../src/world.ts";
for (const plan of plans)
  test("城市布局及工程往返 · " + plan, () => {
    const city = { ...make("城市", 317, 214), plan };
    const parts = cityPlan(city);
    if (plan === "空白") return assert.equal(parts.length, 0);
    assert.equal(parts.filter((o) => o.kind === "城界").length, 1);
    assert.ok(parts.some((o) => o.kind === "道路"));
    const lanes = parts.filter((o) => o.subtype === "支路");
    assert.ok(lanes.length > 0);
    for (const lane of lanes) {
      assert.equal(lane.map, city.id);
      assert.equal(lane.kind, "道路");
      assert.ok(
        parts.some(
          (o) => o.kind === "分区" && inside(o.points, lane.x, lane.y),
        ),
      );
    }
    const zones = parts.filter((o) => o.kind === "分区");
    assert.ok(zones.length > 5);
    assert.equal(
      parts.some((o) => o.kind === "河流"),
      plan === "滨河",
    );
    for (const building of parts.filter((o) => o.kind === "建筑")) {
      const district = zones.find((o) => o.id === building.parent);
      assert.ok(buildings.includes(building.subtype));
      assert.ok(inside(district.points, building.x, building.y));
    }
    const world = {
      schema_version: "0.2",
      id: "test",
      settings: defaults,
      items: [city, ...parts],
    };
    assert.deepEqual(validate(JSON.parse(JSON.stringify(world))), world);
  });
test("旧版世界可读取", () => {
  const world = {
    schema_version: "0.2",
    id: "legacy",
    settings: defaults,
    items: [make("城市", 20, 30)],
  };
  assert.deepEqual(validate(world), world);
});
