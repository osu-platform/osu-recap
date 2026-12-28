import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { entrances } from "./entries.js";

function fixture(points) {
  const snapshot = sample();
  const edge = snapshot.facts.find(e => e.kind === "edge" && e.direction === "in");
  snapshot.facts = snapshot.facts.filter(e => e.kind !== "edge");
  points.forEach(([building, gate], i) => snapshot.facts.push({
    ...edge, key: "in-" + i, location: {building, gate},
    time: {...edge.time, at:"2026-10-14T09:" + String(i).padStart(2,"0") + ":00"},
    point: {building, gate},
  }));
  return snapshot;
}

test("keep repeated visits, deduplicate identical edges and filter out-of-scope events", () => {
  const s = fixture([["корп. 03","т. 1"],["3","01"],[undefined, undefined]]);
  const edge = s.facts.at(-1);
  s.facts.push({...edge}, {...edge,key:"exit",direction:"out"},
    {...edge,key:"conflicted",issues:["conflict"]},
    {...edge,key:"late",time:{at:s.period.cutoff}},
    {...edge,key:"early",time:{at:"2025-12-30T09:00:00"}});
  const result = entrances(s);
  assert.equal(result.total,3);
  assert.equal(result.rows.reduce((n,r)=>n+r.count,0),3);
  assert.equal(result.leader.id,"3");
  assert.equal(result.gate.count,2);
  assert.equal(result.rows[1].id,"");
});

test("building and gate leaders are independent", () => {
  const result = entrances(fixture([["3","1"],["3","2"],["3","3"],["16","2"],["16","2"]]));
  assert.equal(result.leader.id,"3");
  assert.equal(result.gate.id,"16");
  assert.equal(result.gate.count,2);
});

test("ties, missing number, single visit and no visits", () => {
  const tie = entrances(fixture([["16","1"],["ФОЗ","2"]]));
  assert.equal(tie.leader,null);
  assert.equal(tie.gate,null);
  assert.equal(entrances(fixture([["17","вход"]])).gate,null);
  assert.equal(entrances(fixture([["ФОЗ","1"]])).gate.id,"ФОЗ");
  assert.equal(entrances(fixture([])),null);
});
