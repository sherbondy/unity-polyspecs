"""Verify one Unity Test Runner result and publish only test names and outcomes.

Use a separate Editor log and the time recorded immediately before each run.
The Test Runner may reuse the same XML filename across projects and releases.
"""
from argparse import ArgumentParser
from collections import Counter
from datetime import datetime
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verified(xml, log, mode, since, pid=None):
    require(mode in ("edit", "play"), "Select edit or play")
    require(xml.stat().st_mtime >= since and log.stat().st_mtime >= since, "Stale test output")
    require(xml.stat().st_size < 64 * 1024 * 1024, "Unexpected test report size")
    root = ET.parse(xml).getroot()
    require(root.tag == "test-run" and root.get("result") == "Passed", "Expected a passing test run")
    start = datetime.fromisoformat(root.attrib["start-time"].replace("Z", "+00:00"))
    end = datetime.fromisoformat(root.attrib["end-time"].replace("Z", "+00:00"))
    require(start.tzinfo and end.tzinfo and start <= end and start.timestamp() >= int(since),
            "XML is from an earlier run")
    suites = root.findall(".//test-suite[@type='Assembly']")
    platform = "EditMode" if mode == "edit" else "PlayMode"
    name = "PolySpecs.Checks." + ("Editor" if mode == "edit" else platform) + ".dll"
    require([s.get("name") for s in suites] == [name], "Wrong test assembly")
    values = lambda field: {p.get("value") for p in root.findall(f".//property[@name='{field}']")}
    require(values("platform") == {platform}, "Test mode mismatch")
    if pid is not None:
        require(values("_PID") == {str(pid)}, "XML came from another Editor process")
    cases = root.findall(".//test-case")
    total = len(cases)
    require(total and all(root.get(k) == str(total) for k in ("passed", "total", "testcasecount")),
            "Incomplete test runner totals")
    labels = sorted(t.get("fullname", "") for t in cases)
    require(len(set(labels)) == total and all(t.get("result") == "Passed" for t in cases),
            "Skipped, duplicate or failing test")
    # Shader expressions in quoted NUnit arguments can include parentheses.
    label = re.compile(r'PolySpecs\.Checks\.[A-Za-z0-9_.]+'
                       r'(?:\((?:[A-Za-z0-9_., /?=:#@-]|"[A-Za-z0-9_., ()/?=:#@-]*")+\))?')
    require(all(label.fullmatch(n)
                and not any(x in n for x in ("/Users/", "/home/", "/private/", "/tmp/")) for n in labels),
            "Review new suite names before publishing")
    # Match the actual run against the last output in this Editor log.
    versions, saved, totals = set(), None, None
    with log.open(encoding="utf-8", errors="replace") as lines:
        for line in lines:
            if match := re.search(r"Initialize engine version: (\d+\.\d+\.\d+[a-z]\d+) \(([a-f0-9]{12})\)", line):
                versions.add(match.groups())
            if line.startswith("Saving results to: "):
                saved = Path(line.removeprefix("Saving results to: ").strip())
                totals = None
            if match := re.search(r"Run finished: (\d+) total, (\d+) passed, (\d+) failed", line):
                totals = tuple(map(int, match.groups()))
    require(len(versions) == 1 and saved and saved.resolve() == xml.resolve(), "Check the Editor log and result path")
    require(totals == (total, total, 0), "Test totals differ from the Unity Pipeline log")
    version, revision = versions.pop()
    return dict(unity=version, revision=revision, mode=mode.title() + " Mode",
                checks=[dict(name=n, result="Passed") for n in labels])


def publish(report, mode, root=ROOT):
    settings = (root / "Playground/ProjectSettings/ProjectVersion.txt").read_text().splitlines()
    version, revision = report["unity"], report["revision"]
    require(f"m_EditorVersion: {version}" in settings and
            f"m_EditorVersionWithRevision: {version} ({revision})" in settings,
            "This test result is from a different Unity version")
    target = root / "Validation" / (mode + "-mode.json")
    old = json.loads(target.read_bytes())
    # Parameters can change as the accepted input range grows. Guard
    # the method and case count to catch a filtered run of a single class.
    def counts(suite):
        return Counter(t["name"].split("(", 1)[0] for t in suite["checks"])
    before, current = counts(old), counts(report)
    require(before <= current, "Test coverage decreased. Review missing checks before replacing the baseline.")
    result = {k: v for k, v in report.items() if k != "revision"}
    target.write_text(json.dumps(result, indent=2) + "\n")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("edit", "play"))
    parser.add_argument("xml", type=Path)
    parser.add_argument("log", type=Path)
    parser.add_argument("--since", required=True, type=float, help="Unix time immediately before the test command")
    parser.add_argument("--pid", type=int, help="Check the Unity Editor process ID recorded in the XML")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args()
    result = verified(args.xml, args.log, args.mode, args.since, args.pid)
    if args.write:
        publish(result, args.mode)
    print(result["unity"], result["mode"], len(result["checks"]), "passed")
