"""Stage isolated navigation tests with only the reviewed sample components."""
from argparse import ArgumentParser
from component_lab import ROOT, stage, verify_inputs

parser = ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
check = parser.parse_args().check
stage("NavExamplesLab", "navigation.lock.json",
      ["NavExampleDriver.cs", "PolySpecs.NavExamples.asmdef"], check)
lab = ROOT / ".work/SampleLab"
for category, folder, files in [
    ("Runtime", "Assets/NavigationLab", ["NavProbe.cs", "WalkerProbe.cs", "BakeProbe.cs",
         "SourcesProbe.cs", "CrossingSetup.cs", "CrossingProbe.cs", "PolySpecs.NavigationLab.asmdef"]),
    ("PlayMode", "Assets/NavTests", ["NavWalkChecks.cs", "NavCrowdChecks.cs", "NavLinkChecks.cs", "PolySpecs.NavTests.asmdef"]),
]:
    contents = {f: (ROOT / "Validation" / category / f).read_bytes() for f in files}
    verify_inputs(lab / folder, contents, files, check)
for name in ("Nav", "Walk", "Islands", "Crossing", "Bake", "Sources"):
    for category, folder, suffix in [("Editor", "AgentScripts", "Trials.cs"), ("Interop", "Inputs", "Trace.js")]:
        path = lab / folder / (name + suffix)
        if path.resolve() != path:
            raise ValueError("Unexpected test input location")
        data = (ROOT / "Validation" / category / path.name).read_bytes()
        if not check:
            path.parent.mkdir(exist_ok=True)
            if not path.exists() or path.read_bytes() != data:
                path.write_bytes(data)
        if path.read_bytes() != data:
            raise ValueError("Restage " + path.name)
print("Navigation trials ready.")
