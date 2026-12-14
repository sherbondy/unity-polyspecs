#!/usr/bin/env python3
"""Stage isolated Playables tests and only the pinned third-party C# components."""
from argparse import ArgumentParser
from component_lab import ROOT, stage, verify_inputs

parser = ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
check = parser.parse_args().check
stage("GraphLab", "playables.lock.json",
      ["GraphLabDriver.cs", "ClockDriver.cs", "TracksDriver.cs", "PolySpecs.GraphLab.asmdef"],
      check, ["ClockChecks.cs", "PolySpecs.GraphTests.asmdef"])

lab = ROOT / ".work/SampleLab"
tests = ["Graph", "Clock", "Clip", "Machine", "Override", "Director", "Layer", "Pose",
         "Palette", "Mix", "Tracks", "Lever"]
probes = [name + "Probe.cs" for name in tests if name not in {"Clock", "Mix", "Tracks", "Lever"}]
contents = {f: (ROOT / "Validation/Runtime" / f).read_bytes() for f in probes}
verify_inputs(lab / "Assets/GraphChecks", contents, probes, check)
for name in tests:
    for source, folder, ending in [("Editor", "AgentScripts", "Trials.cs"), ("Interop", "Inputs", "Trace.js")]:
        path = lab / folder / (name + ending)
        if path.resolve() != path:
            raise ValueError("Unexpected test input location")
        data = (ROOT / "Validation" / source / path.name).read_bytes()
        if not check:
            path.parent.mkdir(exist_ok=True)
            if not path.exists() or path.read_bytes() != data:
                path.write_bytes(data)
        if path.read_bytes() != data:
            raise ValueError("Restage " + path.name)
print(len(tests), "Playables and binding trials ready.")
