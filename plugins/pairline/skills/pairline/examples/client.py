"""One preview or sync cycle. Give each account its own private SQLite file."""
import json
import os
import sqlite3
import time
from http.client import HTTPSConnection
from urllib.parse import urlencode

BASE = "status=verified&scope=cross_platform"


def request_headers(key, identify):
    headers = {"Authorization": "Bearer " + key}
    if identify:
        headers["User-Agent"] = "Pairline-Example/1"
    return headers


def retry_delay(value):
    from email.utils import parsedate_to_datetime
    import math
    if not value or value.isdigit():
        return int(value or 5)
    return max(0, math.ceil(parsedate_to_datetime(value).timestamp() - time.time()))


def live(query, *, markets=False):
    key = os.environ.get("PAIRLINE_API_KEY")
    if not key:
        raise RuntimeError("Check local Pairline credentials")
    conn = HTTPSConnection("api.pairline.dev", timeout=20)
    try:
        conn.request("GET", ("/v1/markets" if markets else "/v1/pairs") + ("?" + query if query else ""), headers=request_headers(key, os.environ.get("PAIRLINE_IDENTIFY_EXAMPLE") == "1"))
        reply = conn.getresponse()
        body = json.load(reply) if reply.status == 200 else None
        return reply.status, body, retry_delay(reply.getheader("Retry-After")) if reply.status in (429,503) else 0
    except Exception:
        raise RuntimeError("Pairline request failed") from None
    finally:
        conn.close()


def read(query, send, sleep):
    for attempt in range(4):
        status, page, wait = send(query)
        if status == 200:
            if not page.get("nextToken") or type(page["hasMore"]) is not bool:
                raise ValueError("Invalid page")
            return page
        if status == 410:
            return None
        if status == 401:
            raise RuntimeError("Check local Pairline credentials")
        if status not in (429, 503) or attempt == 3:
            raise RuntimeError(f"Pairline HTTP {status}")
        sleep(wait)


def query(gemini):
    return BASE + ("&platform=gemini" if gemini else "")


def checked(pairs, gemini):
    if gemini and any(not any(c["platform"] == "gemini" for c in p["contracts"].values()) for p in pairs):
        raise RuntimeError("Unexpected pair in Gemini feed")
    return pairs


def preview(send=live, sleep=time.sleep, *, gemini=False):
    page = read(query(gemini) + "&limit=5", send, sleep)
    if page is None:
        raise RuntimeError("Unexpected preview expiry")
    return checked(page["pairs"], gemini), page["hasMore"]


def sync(path, send=live, sleep=time.sleep, *, gemini=False):
    db = sqlite3.connect(path)
    try:
        db.execute("CREATE TABLE IF NOT EXISTS stage(id TEXT PRIMARY KEY, body TEXT)")
        db.execute("CREATE TABLE IF NOT EXISTS cursor_state(id INTEGER PRIMARY KEY, token TEXT)")
        row = db.execute("SELECT token FROM cursor_state WHERE id=1").fetchone()
        token = row[0] if row else None
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS feed_filter(id INTEGER PRIMARY KEY, query TEXT)")
            db.execute("INSERT OR IGNORE INTO feed_filter VALUES(1,?)", (BASE if token else query(gemini),))
            if db.execute("SELECT query FROM feed_filter WHERE id=1").fetchone()[0] != query(gemini):
                raise RuntimeError("Use a separate database for each filter")
        catch_up = bool(token)
        reset = False
        while True:
            page = read(urlencode({"token": token}) if token else query(gemini), send, sleep)
            if page is None:
                if reset or not token:
                    raise RuntimeError("Repeated expiry")
                with db:
                    db.execute("DELETE FROM stage")
                    db.execute("DELETE FROM cursor_state")
                token, catch_up, reset = None, False, True
                continue
            if page["hasMore"] and token == page["nextToken"]:
                raise ValueError("Non-advancing cursor")
            token = page["nextToken"]
            with db:
                for pair in checked(page["pairs"], gemini):
                    db.execute("REPLACE INTO stage VALUES (?,?)", (pair["id"], json.dumps(pair)))
                for item in page["removed"]:
                    db.execute("DELETE FROM stage WHERE id=?", (item["id"],))
                db.execute("REPLACE INTO cursor_state VALUES (1,?)", (token,))
            if page["hasMore"]:
                catch_up = True
            elif catch_up:
                catch_up = False
            else:
                rows = [json.loads(r[0]) for r in db.execute("SELECT body FROM stage ORDER BY id")]
                return checked(rows, gemini)
    finally:
        db.close()
