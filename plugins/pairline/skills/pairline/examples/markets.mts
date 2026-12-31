import { DatabaseSync } from "node:sqlite";
import { read, request, type Pair, type Send } from "./client.mts";

export type Assessment = Pair["combinations"][number] & {
  id:string; subjectId:string; generation:number; discoveredAt:string; updatedAt:string;
};
export type Market = {
  id:string; question:string; placement:"provisional"|"established";
  contracts:Pair["contracts"]; candidates:string[]; affirmative:Record<string,string>;
  assessments:Assessment[];
};
export type MarketPage = {
  markets:Market[]; removed:{id:string}[]; cutoff:number; nextToken:string; hasMore:boolean;
};
type Sleep = (seconds:number) => Promise<void>;
const live:Send<MarketPage> = query => request<MarketPage>(query, true);

function validate(page:MarketPage, cutoff?:number|null) {
  if (!Number.isSafeInteger(page.cutoff) || page.cutoff < 0 ||
      (cutoff != null && page.cutoff !== cutoff) || typeof page.nextToken !== "string" ||
      !Array.isArray(page.markets) || !Array.isArray(page.removed))
    throw new Error("Invalid markets page");
  const seen = new Set<string>();
  for (const {id} of [...page.markets, ...page.removed]) {
    if (!id || typeof id !== "string" || seen.has(id)) throw new Error("Invalid or repeated market ID");
    seen.add(id);
  }
  for (const m of page.markets) {
    for (const c of Object.values(m.contracts)) {
      if (!c.platform || !c.platformId || typeof c.platform !== "string" || typeof c.platformId !== "string")
        throw new Error("Invalid contract");
    }
    if (!Array.isArray(m.assessments)) throw new Error("Missing assessments");
    for (const a of m.assessments) {
      if (!Number.isSafeInteger(a.generation) || a.generation < 0 || !a.status || typeof a.status !== "string" || !a.id || !Object.keys(a.positions).length ||
          Object.keys(a.positions).some(k => !Object.hasOwn(m.contracts,k))) throw new Error("Invalid assessment");
    }
  }
  return page;
}

export function assessments(markets:Market[]) {
  const result = new Map<string,{assessment:Assessment; contracts:Market["contracts"]; markets:Market[]}>();
  for (const market of markets) for (const a of market.assessments) {
    const entry = result.get(a.id) ?? {assessment:a, contracts:market.contracts, markets:[] as Market[]};
    entry.markets.push(market);
    if (entry.assessment.generation < a.generation) { entry.assessment = a; entry.contracts = market.contracts; }
    result.set(a.id,entry);
  }
  return result;
}

export function verified(markets:Market[]) {
  return [...assessments(markets).values()].filter(({assessment:a,contracts}) =>
    a.status === "verified" && new Set(Object.keys(a.positions).map(k=>contracts[k].platform)).size >= 2);
}

export async function preview(send:Send<MarketPage>=live, sleep?:Sleep) {
  const page = await read("",send,sleep);
  if (!page) throw new Error("Unexpected preview expiry");
  return validate(page);
}

// Use one writer and a separate private file per account. Publish only the return value.
export async function sync(path:string, send:Send<MarketPage>=live, sleep?:Sleep):Promise<Market[]> {
  const db = new DatabaseSync(path);
  try {
    db.exec("CREATE TABLE IF NOT EXISTS feed_filter(id INTEGER PRIMARY KEY, query TEXT)");
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='cursor_state' AND NOT EXISTS(SELECT 1 FROM feed_filter WHERE id=1)").get())
      throw new Error("Use a separate database for markets");
    db.exec("INSERT OR IGNORE INTO feed_filter VALUES(1,'/v1/markets')");
    if (db.prepare("SELECT query FROM feed_filter WHERE id=1").get()?.query !== "/v1/markets")
      throw new Error("Use a separate database for markets");
    db.exec("CREATE TABLE IF NOT EXISTS markets(id TEXT PRIMARY KEY, body TEXT)");
    db.exec("CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, token TEXT, cutoff INTEGER)");
    const state = db.prepare("SELECT token,cutoff FROM checkpoint WHERE id=1");
    let saved = state.get();
    function begin() {
      db.exec("BEGIN IMMEDIATE");
      const current = state.get();
      if (current?.token !== saved?.token || current?.cutoff !== saved?.cutoff)
        throw new Error("Concurrent markets writer");
    }
    let token = saved?.token as string|undefined;
    let cutoff = saved?.cutoff as number|null|undefined;
    let catchUp = Boolean(token), reset = false;
    const put = db.prepare("REPLACE INTO markets VALUES (?,?)");
    const drop = db.prepare("DELETE FROM markets WHERE id=?");
    const save = db.prepare("REPLACE INTO checkpoint VALUES (1,?,?)");
    const deadline = performance.now() + 86400000;
    const pause = async (seconds:number) => {
      if (performance.now() + seconds*1000 >= deadline) throw new Error("Resume from the saved markets checkpoint");
      if (sleep) await sleep(seconds);
      else await new Promise(resolve => setTimeout(resolve,seconds*1000));
    };
    const seen = new Set<string>();
    for (;;) {
      if (performance.now() >= deadline) throw new Error("Resume from the saved markets checkpoint");
      const page = await read(token ? "token=" + encodeURIComponent(token) : "",send,pause);
      if (!page) {
        if (reset || !token) throw new Error("Repeated expiry");
        begin();
        seen.clear();
        saved = undefined;
        db.exec("DELETE FROM markets; DELETE FROM checkpoint; COMMIT");
        token = undefined;
        cutoff = null;
        catchUp = false;
        reset = true;
        continue;
      }
      validate(page,cutoff);
      if (token) seen.add(token);
      if (page.hasMore && seen.has(page.nextToken)) throw new Error("Non-advancing cursor");
      if (!page.hasMore) seen.clear();
      token = page.nextToken;
      cutoff = page.hasMore ? page.cutoff : null;
      begin();
      for (const market of page.markets) put.run(market.id, JSON.stringify(market));
      for (const item of page.removed) drop.run(item.id);
      save.run(token,cutoff);
      saved = {token,cutoff};
      const result = !page.hasMore && !catchUp
        ? db.prepare("SELECT body FROM markets ORDER BY id").all().map(row => JSON.parse(row.body as string) as Market)
        : undefined;
      db.exec("COMMIT");
      if (result) return result;
      catchUp = page.hasMore;
    }
  } finally {
    db.close();
  }
}
