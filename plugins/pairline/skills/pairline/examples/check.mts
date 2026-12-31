import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preview, requestHeaders, sync, type Pair } from "./client.mts";

assert.deepEqual(requestHeaders("test", false), {authorization:"Bearer test"});
assert.deepEqual(requestHeaders("test", true), {authorization:"Bearer test", "User-Agent":"Pairline-Example/1"});

const fixture = (name:string) => JSON.parse(readFileSync(new URL("../fixtures/" + name + ".json", import.meta.url), "utf8"));
const pairs:Record<string,Pair> = fixture("pairs");
type Step = {query:string; restart?:boolean; status?:number; wait?:number; pairs?:string[]; next?:string; more?:boolean; removed?:string[]};
type Case = {name:string; gemini?:boolean; steps:Step[]; expect?:string[]; error?:string};
const dir = mkdtempSync(join(tmpdir(), "pairline-"));
const restart = new Error("restart");
try {
  for (const test of fixture("cases") as Case[]) {
    const waits:number[] = [];
    const expected = test.steps.flatMap(s => s.wait ? [s.wait] : []);
    const sleep = async (seconds:number) => { waits.push(seconds); };
    const send = async (query:string) => {
      const step = test.steps[0];
      assert.equal(query, step.query);
      if (step.restart) { step.restart = false; throw restart; }
      test.steps.shift();
      if (step.status) return {status:step.status, wait:step.wait ?? 0};
      return {status:200, wait:0, page:{
        pairs:step.pairs!.map(k => pairs[k]),
        removed:(step.removed ?? []).map(k => ({id:pairs[k].id, reason:"withdrawn"})),
        nextToken:step.next!, hasMore:step.more ?? false
      }};
    };
    if (test.name === "resume") {
      // Recreate the v1.2.2 schema with an existing default token.
      const file = join(dir, "feed.db");
      const db = new DatabaseSync(file);
      db.exec("DROP TABLE feed_filter");
      db.close();
      await assert.rejects(sync(file, send, sleep, true), /separate database/);
    }
    const run = () => sync(join(dir,test.gemini ? "gemini.db" : "feed.db"), send, sleep, test.gemini);
    if (test.error) await assert.rejects(run, {message:test.error});
    else {
      let result:Pair[];
      if (test.name.endsWith("preview")) {
        const response = await preview(send, sleep, test.gemini);
        assert(response.hasMore);
        result = response.pairs;
        for (const pair of result) for (const combo of pair.combinations) {
          for (const [id, outcome] of Object.entries(combo.positions)) {
            const contract = pair.contracts[id];
            console.log(contract.platform, contract.platformId, outcome, combo.status);
          }
        }
      } else {
        try { result = await run(); }
        catch (e) { if (e !== restart) throw e; result = await run(); }
      }
      assert.deepEqual(result, test.expect!.map(k => pairs[k]));
    }
    if (test.name === "gemini-sync")
      await assert.rejects(sync(join(dir,"gemini.db"), send, sleep), /separate database/);
    assert.deepEqual(waits, expected);
    assert.equal(test.steps.length, 0);
    console.log(test.name, "passed");
  }
} finally {
  rmSync(dir, {recursive:true, force:true});
}

import * as markets from "./markets.mts";
const sample:markets.MarketPage = fixture("markets");
const group = sample.markets[0];
assert.equal(new Set(Object.values(group.contracts).map(c => c.platform)).size,4);
assert.equal(markets.assessments([group]).size,3);
function replies(...steps:[string,markets.MarketPage|number|null][]) {
  return async (query:string) => {
    const [expected,response] = steps.shift()!;
    assert.equal(query,expected);
    if (response === null) throw restart;
    if (typeof response === "number") return {status:response,wait:1};
    return {status:200,page:response,wait:0};
  };
}
assert.deepEqual(await markets.preview(replies(["",sample])),sample);
const folder = mkdtempSync(join(tmpdir(),"markets-"));
try {
  const path = join(folder,"markets.db");
  const shared = {...group,id:"m2"};
  assert.equal(markets.assessments([group,shared]).size,3);
  const first = {...sample,markets:[group,shared],hasMore:true,nextToken:"a+/="};
  const resume = "token=a%2B%2F%3D";
  await assert.rejects(markets.sync(path,replies(["",first],[resume,null])),/restart/);
  await assert.rejects(markets.sync(path,replies([resume,{...sample,cutoff:43}])),/Invalid/);
  const empty = {...sample,markets:[],nextToken:"b",hasMore:true};
  const final = {...sample,markets:[],removed:[{id:"m1"}],nextToken:"c"};
  const waits:number[] = [];
  const send = replies([resume,429],[resume,empty],["token=b",final],
    ["token=c",{...final,removed:[],cutoff:43,nextToken:"d"}]);
  assert.deepEqual(await markets.sync(path,send,async n=>{waits.push(n)}),[shared]);
  assert.deepEqual(waits,[1]);
  await assert.rejects(sync(path,async () => {throw restart}),/separate database/);
  const updated = {...shared, assessments:[{...group.assessments[0], generation:2}]};
  const replacement = {...sample, markets:[updated], cutoff:44, nextToken:"e"};
  assert.deepEqual(await markets.sync(path,replies(["token=d",replacement],["token=e",{...replacement,markets:[]}])),[updated]);
  assert.deepEqual(await markets.sync(path,replies(["token=e",first],[resume,410],["",replacement])),[updated]);
  const legacy = join(folder,"pairs.db");
  await assert.rejects(sync(legacy,async () => {throw restart}),/restart/);
  await assert.rejects(markets.sync(legacy,replies()),/separate database/);
} finally {
  rmSync(folder,{recursive:true,force:true});
}
console.log("Grouped preview, restart, cutoff, retries, overlap, removal, expiry and feed isolation passed");
const a = group.assessments[0];
const newer = {...group,id:"other",assessments:[{...a,generation:2,status:"pending"}]};
assert.equal(markets.assessments([newer,group]).get(a.id)?.markets.length,2);
assert.equal(markets.verified([newer,group]).length,2);
const raceDir = mkdtempSync(join(tmpdir(),"race-"));
try {
  const path = join(raceDir,"race.db");
  await assert.rejects(markets.sync(path,async () => {
    await markets.sync(path,replies(["",sample]));
    return {status:200,page:{...sample,nextToken:"older"},wait:0};
  }),/Concurrent/);
} finally {
  rmSync(raceDir,{recursive:true,force:true});
}
const same = {...newer, contracts:{...group.contracts,c5:group.contracts.c1},
  assessments:[{...a,generation:2,positions:{c1:"yes",c5:"no"}}]};
assert.equal(markets.verified([group,same]).length,2);
const cycle = {...sample,hasMore:true,nextToken:"x"};
await assert.rejects(markets.sync(":memory:",replies(["",cycle],["token=x",{...cycle,nextToken:"y"}],
  ["token=y",cycle])),/Non-advancing/);
await assert.rejects(markets.preview(replies(["",{...sample,markets:[{...group,assessments:[{...a,generation:-1}]}]}])),/Invalid/);
