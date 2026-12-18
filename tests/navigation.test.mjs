import test from "node:test";
import assert from "node:assert/strict";
import {
  townScale,
  localCamera,
  worldCamera,
  zoomAt,
} from "../src/navigation.ts";
import { cityPlan, make, inside } from "../src/world.ts";
test("城市镜头切换和鼠标锚点保持屏幕坐标", () => {
  for (const size of [50, 100, 160]) {
    const town = { x: 575, y: 802, urban: { size } };
    const v = { x: -5000, y: -7450, z: 10 };
    const c = localCamera(v, town),
      k = townScale(town);
    assert.ok(
      Math.abs((town.x + 122 * k) * v.z + v.x - (922 * c.z + c.x)) < 1e-7,
    );
    const back = worldCamera(c, town);
    for (const key of ["x", "y", "z"])
      assert.ok(Math.abs(v[key] - back[key]) < 1e-7);
    const next = zoomAt(c, 12, 541, 360);
    assert.ok(Math.abs((541 - next.x) / 12 - (541 - c.x) / c.z) < 1e-7);
    assert.ok(Math.abs((360 - next.y) / 12 - (360 - c.y) / c.z) < 1e-7);
  }
});
for (const plan of ["多中心", "环放"])
  test(plan + " · 多种密度与种子检查", () => {
    for (let seed = 0; seed < 24; seed++) {
      const city = {
        ...make("城市", 240, 380),
        plan,
        urban: { seed, density: 50, size: 100 },
      };
      const small = cityPlan(city);
      city.urban.density = 160;
      const large = cityPlan(city);
      assert.ok(large.length > small.length);
      assert.deepEqual(
        large.map((o) => o.points),
        cityPlan(city).map((o) => o.points),
      );
      for (const part of large) {
        for (const [x, y] of part.points || [])
          assert.ok(x >= 0 && x <= 1600 && y >= 0 && y <= 900);
        if (part.kind === "建筑")
          assert.ok(
            inside(
              large.find((o) => o.id === part.parent).points,
              part.x,
              part.y,
            ),
          );
      }
    }
  });
