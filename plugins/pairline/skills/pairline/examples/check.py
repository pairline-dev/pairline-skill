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
        steps = case["steps"]
        expected = [s["wait"] for s in steps if "wait" in s]
        waits = []
        try:
            if case["name"] == "preview":
                result, more = preview(send, waits.append)
                assert more
                for pair in result:
                    for combo in pair["combinations"]:
                        for k, outcome in combo["positions"].items():
                            contract = pair["contracts"][k]
                            print(contract["platform"], contract["platformId"], outcome, combo["status"])
            else:
                try:
                    result = sync(Path(folder) / "feed.db", send, waits.append)
                except Restart:
                    result = sync(Path(folder) / "feed.db", send, waits.append)
            assert result == [pairs[k] for k in case["expect"]]
        except RuntimeError as error:
            assert str(error) == case["error"]
        assert not steps and waits == expected
        print(case["name"], "passed")
