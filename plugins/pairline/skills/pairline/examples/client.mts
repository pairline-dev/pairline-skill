import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

export type Pair = {
  id: string;
  contracts: Record<string, {platform:string; platformId:string; question:string; url:string}>;
  combinations: {positions:Record<string,string>; status:string; confidence:string}[];
};
export type Page = {pairs:Pair[]; removed:{id:string}[]; nextToken:string; hasMore:boolean};
type Reply<T = Page> = {status:number; page?:T; wait:number};
export type Send<T = Page> = (query:string) => Promise<Reply<T>>;
type Sleep = (seconds:number) => Promise<void>;
const pause: Sleep = async seconds => { await delay(seconds * 1000); };
const base = "status=verified&scope=cross_platform";

export function requestHeaders(key:string, identify:boolean):Record<string,string> {
  const headers:Record<string,string> = {authorization:"Bearer " + key};
  if (identify) headers["User-Agent"] = "Pairline-Example/1";
  return headers;
}

const live: Send = query => request<Page>(query, false);

export async function request<T>(query:string, markets:boolean): Promise<Reply<T>> {
  const key = process.env.PAIRLINE_API_KEY;
  if (!key) throw new Error("Check local Pairline credentials");
  try {
    const url = markets ? "https://api.pairline.dev/v1/markets" : "https://api.pairline.dev/v1/pairs";
    const res = await fetch(url + (query ? "?" + query : ""), {
      headers:requestHeaders(key, process.env.PAIRLINE_IDENTIFY_EXAMPLE === "1"), redirect:"error", signal:AbortSignal.timeout(20000)
    });
    const value = [429,503].includes(res.status) && res.headers.get("retry-after") || "5";
    const wait = /^\d+$/.test(value) ? Number(value) : Math.max(0, Math.ceil((Date.parse(value)-Date.now())/1000));
    if (!Number.isInteger(wait) || wait < 0 || wait > 2147483) throw new Error();
    if (res.status === 200) return {status:200, page:await res.json() as T, wait};
    await res.body?.cancel();
    return {status:res.status, wait};
  } catch {
    throw new Error("Pairline request failed");
  }
}

export async function read<T extends {nextToken:string; hasMore:boolean}>(query:string, send:Send<T>, sleep:Sleep=pause) {
  for (let attempt = 0; ; attempt++) {
    const {status,page,wait} = await send(query);
    if (status === 200) {
      if (!page?.nextToken || typeof page.hasMore !== "boolean") throw new Error("Invalid page");
      return page;
    }
    if (status === 410) return null;
    if (status === 401) throw new Error("Check local Pairline credentials");
    if (![429,503].includes(status) || attempt === 3) throw new Error("Pairline HTTP " + status);
    await sleep(wait);
  }
}

const queryFor = (gemini:boolean) => base + (gemini ? "&platform=gemini" : "");

function checked(pairs:Pair[], gemini:boolean) {
  if (gemini && pairs.some(p => !Object.values(p.contracts).some(c => c.platform === "gemini")))
    throw new Error("Unexpected pair in Gemini feed");
  return pairs;
}

export async function preview(send:Send=live, sleep:Sleep=pause, gemini=false) {
  const page = await read(queryFor(gemini) + "&limit=5", send, sleep);
  if (!page) throw new Error("Unexpected preview expiry");
  return {pairs:checked(page.pairs, gemini), hasMore:page.hasMore};
}

export async function sync(path:string, send:Send=live, sleep:Sleep=pause, gemini=false):Promise<Pair[]> {
  const db = new DatabaseSync(path);
  try {
    db.exec("CREATE TABLE IF NOT EXISTS stage(id TEXT PRIMARY KEY, body TEXT)");
    db.exec("CREATE TABLE IF NOT EXISTS cursor_state(id INTEGER PRIMARY KEY, token TEXT)");
    let token = db.prepare("SELECT token FROM cursor_state WHERE id=1").get()?.token as string | undefined;
    db.exec("CREATE TABLE IF NOT EXISTS feed_filter(id INTEGER PRIMARY KEY, query TEXT)");
    db.prepare("INSERT OR IGNORE INTO feed_filter VALUES(1,?)").run(token ? base : queryFor(gemini));
    if (db.prepare("SELECT query FROM feed_filter WHERE id=1").get()?.query !== queryFor(gemini))
      throw new Error("Use a separate database for each filter");
    let catchUp = Boolean(token), reset = false;
    const put = db.prepare("REPLACE INTO stage VALUES (?,?)");
    const drop = db.prepare("DELETE FROM stage WHERE id=?");
    const save = db.prepare("REPLACE INTO cursor_state VALUES (1,?)");
    for (;;) {
      const page = await read(token ? "token=" + encodeURIComponent(token) : queryFor(gemini), send, sleep);
      if (!page) {
        if (reset || !token) throw new Error("Repeated expiry");
        db.exec("BEGIN; DELETE FROM stage; DELETE FROM cursor_state; COMMIT");
        token = undefined;
        catchUp = false;
        reset = true;
        continue;
      }
      if (page.hasMore && token === page.nextToken) throw new Error("Non-advancing cursor");
      checked(page.pairs, gemini);
      db.exec("BEGIN");
      for (const pair of page.pairs) put.run(pair.id, JSON.stringify(pair));
      for (const item of page.removed) drop.run(item.id);
      token = page.nextToken;
      save.run(token);
      db.exec("COMMIT");
      if (page.hasMore) catchUp = true;
      else if (catchUp) catchUp = false;
      else return checked(db.prepare("SELECT body FROM stage ORDER BY id").all()
        .map(row => JSON.parse(row.body as string) as Pair), gemini);
    }
  } finally {
    db.close();
  }
}
