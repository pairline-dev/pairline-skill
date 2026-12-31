"""Grouped markets. One writer and a separate private SQLite file per account."""
import json
import sqlite3
import time
from functools import partial
from urllib.parse import urlencode

from client import live, read

send_live = partial(live, markets=True)


def validate(page, cutoff=None):
    if (type(page["cutoff"]) is not int or page["cutoff"] < 0
            or (cutoff is not None and page["cutoff"] != cutoff)
            or not isinstance(page["nextToken"], str)):
        raise ValueError("Invalid markets checkpoint")
    seen = set()
    for field in ("markets", "removed"):
        if not isinstance(page[field], list):
            raise ValueError("Expected an array")
        for row in page[field]:
            key = row["id"]
            if not isinstance(key, str) or not key or key in seen:
                raise ValueError("Invalid or repeated market ID")
            seen.add(key)
            if field == "markets":
                for contract in row["contracts"].values():
                    if not all(isinstance(contract[k], str) and contract[k] for k in ("platform", "platformId")):
                        raise ValueError("Invalid contract")
                if not isinstance(row["assessments"], list):
                    raise ValueError("Missing assessments")
                for item in row["assessments"]:
                    if (type(item["generation"]) is not int or item["generation"] < 0
                            or not isinstance(item["status"], str) or not item["status"]
                            or not item["id"] or not item["positions"]
                            or not row["contracts"].keys() >= item["positions"].keys()):
                        raise ValueError("Invalid assessment")
    return page


def assessments(markets):
    """Deduplicate only in a complete view. Never infer other combinations."""
    result = {}
    for market in markets:
        for a in market["assessments"]:
            entry = result.setdefault(a["id"], {"assessment": a, "contracts": market["contracts"], "markets": []})
            entry["markets"].append(market)
            if entry["assessment"]["generation"] < a["generation"]:
                entry["assessment"] = a
                entry["contracts"] = market["contracts"]
    return result


def verified(markets):
    for entry in assessments(markets).values():
        item = entry["assessment"]
        contracts = entry["contracts"]
        if item["status"] == "verified" and len({contracts[k]["platform"] for k in item["positions"]}) >= 2:
            yield entry


def preview(send=send_live, sleep=time.sleep):
    page = read("", send, sleep)
    if page is None:
        raise RuntimeError("Unexpected preview expiry")
    return validate(page)


def sync(path, send=send_live, sleep=time.sleep):
    db = sqlite3.connect(path)
    try:
        with db:
            db.execute("CREATE TABLE IF NOT EXISTS feed_filter(id INTEGER PRIMARY KEY, query TEXT)")
            if db.execute("SELECT 1 FROM sqlite_master WHERE name='cursor_state' AND NOT EXISTS(SELECT 1 FROM feed_filter WHERE id=1)").fetchone():
                raise RuntimeError("Use a separate database for markets")
            db.execute("INSERT OR IGNORE INTO feed_filter VALUES(1,'/v1/markets')")
            if db.execute("SELECT query FROM feed_filter WHERE id=1").fetchone()[0] != "/v1/markets":
                raise RuntimeError("Use a separate database for markets")
            db.execute("CREATE TABLE IF NOT EXISTS markets(id TEXT PRIMARY KEY, body TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY, token TEXT, cutoff INTEGER)")
        saved = db.execute("SELECT token, cutoff FROM checkpoint WHERE id=1").fetchone()
        token, cutoff = saved or (None, None)
        catch_up, reset = bool(token), False
        def begin():
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT token, cutoff FROM checkpoint WHERE id=1").fetchone() != saved:
                raise RuntimeError("Concurrent markets writer")

        deadline = time.monotonic() + 86400
        def pause(seconds):
            if time.monotonic() + seconds >= deadline:
                raise TimeoutError("Resume from the saved markets checkpoint")
            sleep(seconds)

        seen = set()
        while True:
            if time.monotonic() >= deadline:
                raise TimeoutError("Resume from the saved markets checkpoint")
            page = read(urlencode({"token": token}) if token else "", send, pause)
            if page is None:
                if reset or not token:
                    raise RuntimeError("Repeated expiry")
                with db:
                    begin()
                    db.execute("DELETE FROM markets")
                    db.execute("DELETE FROM checkpoint")
                seen.clear()
                saved = None
                token, cutoff, catch_up, reset = None, None, False, True
                continue
            validate(page, cutoff)
            seen.add(token)
            if page["hasMore"] and page["nextToken"] in seen:
                raise ValueError("Non-advancing cursor")
            if not page["hasMore"]:
                seen.clear()
            token = page["nextToken"]
            cutoff = page["cutoff"] if page["hasMore"] else None
            with db:
                begin()
                for market in page["markets"]:
                    db.execute("REPLACE INTO markets VALUES (?,?)", (market["id"], json.dumps(market)))
                for item in page["removed"]:
                    db.execute("DELETE FROM markets WHERE id=?", (item["id"],))
                db.execute("REPLACE INTO checkpoint VALUES (1,?,?)", (token, cutoff))
                if not page["hasMore"] and not catch_up:
                    return [json.loads(r[0]) for r in db.execute("SELECT body FROM markets ORDER BY id")]
            saved = (token, cutoff)
            if page["hasMore"]:
                catch_up = True
            elif catch_up:
                catch_up = False
    finally:
        db.close()
