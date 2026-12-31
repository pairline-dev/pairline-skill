import sqlite3
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from client import preview, request_headers, sync

assert request_headers("test", False) == {"Authorization": "Bearer test"}
assert request_headers("test", True) == {"Authorization": "Bearer test", "User-Agent": "Pairline-Example/1"}

fixtures = Path(__file__).resolve().parents[1] / "fixtures"
pairs = json.loads((fixtures / "pairs.json").read_text())


class Restart(Exception):
    pass


def send(query):
    step = steps[0]
    assert step["query"] == query
    if step.pop("restart", False):
        raise Restart()
    steps.pop(0)
    if "status" in step:
        return step["status"], None, step.get("wait", 0)
    page = dict(pairs=[pairs[x] for x in step["pairs"]],
                removed=[dict(id=pairs[x]["id"], reason="withdrawn") for x in step.get("removed", [])],
                nextToken=step["next"], hasMore=step.get("more", False))
    return 200, page, 0


with TemporaryDirectory() as folder:
    for case in json.loads((fixtures / "cases.json").read_text()):
        gemini = case.get("gemini", False)
        path = Path(folder) / ("gemini.db" if gemini else "feed.db")
        steps = case["steps"]
        if case["name"] == "resume":
            # Recreate the v1.2.2 schema with an existing default token.
            db = sqlite3.connect(path)
            db.execute("DROP TABLE feed_filter")
            db.close()
            try:
                sync(path, send, lambda _: None, gemini=True)
            except RuntimeError as error:
                assert str(error) == "Use a separate database for each filter"
            else:
                raise AssertionError("Accepted legacy token for a filtered sync")
        expected = [s["wait"] for s in steps if "wait" in s]
        waits = []
        try:
            if case["name"].endswith("preview"):
                result, more = preview(send, waits.append, gemini=gemini)
                assert more
                for pair in result:
                    for combo in pair["combinations"]:
                        for k, outcome in combo["positions"].items():
                            contract = pair["contracts"][k]
                            print(contract["platform"], contract["platformId"], outcome, combo["status"])
            else:
                try:
                    result = sync(path, send, waits.append, gemini=gemini)
                except Restart:
                    result = sync(path, send, waits.append, gemini=gemini)
            assert result == [pairs[k] for k in case["expect"]]
        except RuntimeError as error:
            assert str(error) == case["error"]
        assert not steps and waits == expected
        print(case["name"], "passed")

    try:
        sync(path, send, waits.append, gemini=not gemini)
    except RuntimeError as error:
        assert str(error) == "Use a separate database for each filter"
    else:
        raise AssertionError("Accepted another filter's checkpoint")

import markets
from unittest import TestCase

check = TestCase()
sample = json.loads((fixtures / "markets.json").read_text())
group = sample["markets"][0]
assert len({c["platform"] for c in group["contracts"].values()}) == 4
assert len(markets.assessments([group])) == 3


def replies(*steps):
    def send(q):
        expected, response = send.steps.pop(0)
        assert expected == q
        if response is None:
            raise Restart
        if isinstance(response, int):
            return response, None, 1
        return 200, response, 0
    send.steps = list(steps)
    return send


assert markets.preview(replies(("", sample))) == sample
with TemporaryDirectory() as folder:
    path = str(Path(folder) / "markets.db")
    shared = dict(group, id="m2")
    assert len(markets.assessments([group, shared])) == 3
    first = dict(sample, markets=[group, shared], hasMore=True, nextToken="a+/=")
    resume = "token=a%2B%2F%3D"
    with check.assertRaises(Restart):
        markets.sync(path, replies(("", first), (resume, None)))
    with check.assertRaises(ValueError):
        markets.sync(path, replies((resume, dict(sample, cutoff=43))))
    empty = dict(sample, markets=[], nextToken="b", hasMore=True)
    final = dict(sample, markets=[], removed=[{"id":"m1"}], nextToken="c")
    waits = []
    send = replies((resume, 429), (resume, empty), ("token=b", final),
                   ("token=c", dict(final, removed=[], cutoff=43, nextToken="d")))
    assert markets.sync(path, send, waits.append) == [shared]
    assert waits == [1] and not send.steps
    with check.assertRaisesRegex(RuntimeError, "separate database"):
        sync(path, replies())
    updated = dict(shared, assessments=[dict(group["assessments"][0], generation=2)])
    replacement = dict(sample, markets=[updated], cutoff=44, nextToken="e")
    assert markets.sync(path, replies(("token=d", replacement), ("token=e", dict(replacement, markets=[])))) == [updated]
    assert markets.sync(path, replies(("token=e", first), (resume, 410), ("", replacement))) == [updated]
    legacy = str(Path(folder) / "pairs.db")
    with check.assertRaises(Restart):
        sync(legacy, replies(("status=verified&scope=cross_platform", None)))
    with check.assertRaisesRegex(RuntimeError, "separate database"):
        markets.sync(legacy, replies())
print("Grouped preview, restart, cutoff, retries, overlap, removal, expiry and feed isolation passed")
a = group["assessments"][0]
new = dict(group, id="other", assessments=[dict(a, generation=2, status="pending")])
assert len(markets.assessments([new, group])[a["id"]]["markets"]) == 2
assert len(list(markets.verified([new, group]))) == 2
with TemporaryDirectory() as directory:
    path = str(directory) + "/race.db"
    def race(query):
        markets.sync(path, replies(("", sample)))
        return 200, dict(sample, nextToken="older"), 0
    from unittest import TestCase
    with TestCase().assertRaisesRegex(RuntimeError, "Concurrent"):
        markets.sync(path, race)
same = dict(new, contracts=dict(group["contracts"], c5=group["contracts"]["c1"]),
            assessments=[dict(a, generation=2, positions={"c1":"yes","c5":"no"})])
assert len(list(markets.verified([group, same]))) == 2
with check.assertRaisesRegex(ValueError, "Non-advancing"):
    markets.sync(":memory:", replies(("", first), (resume, empty), ("token=b", first)))
with check.assertRaises(ValueError):
    markets.validate(dict(sample, markets=[dict(group, assessments=[dict(a, generation="1")])]))
