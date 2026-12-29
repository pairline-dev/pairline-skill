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
