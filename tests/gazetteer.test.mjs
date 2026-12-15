import test from "node:test";
import assert from "node:assert/strict";
import {bindings, citySvg} from "../src/gazetteer.ts";

const world = {id:"world", items:[
  {id:"city",map:"",kind:"城市",name:"东城",entity_id:"E",x:8,y:9},
  {id:"zone",map:"city",kind:"分区",name:"港区",points:[[1,1],[2,1],[1,2]],x:1,y:1},
  {id:"site",map:"city",parent:"zone",kind:"建筑",name:"<港&塔>",entity_id:"E",x:30,y:40,notes:"private"}
]};
test("one entity retains world and local coordinates and ancestry",()=>{
  const json=bindings(world);
  assert.ok(!json.includes("private"));
  const [town,site]=JSON.parse(json).entities[0].locations;
  assert.equal(town.map_id,"world");
  assert.equal(site.map_id,"city");
  assert.deepEqual(site.position,[30,40]);
  assert.deepEqual(site.path.map(p=>p.id),["city","zone"]);
});
test("city exports escaped editable geometry",()=>{
  const svg=citySvg(world,"city");
  assert.match(svg,/<g id="districts"><polygon/);
  assert.match(svg,/&lt;港&amp;塔&gt;/);
  assert.doesNotMatch(svg,/<image|private/);
  assert.throws(()=>citySvg(world,"missing"));
});
