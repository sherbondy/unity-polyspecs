"""Stage local diagnostics probes and the optional pinned sample scripts."""
from argparse import ArgumentParser
from component_lab import ROOT, stage, verify_inputs


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--local-only", action="store_true", help="Use only PolySpecs probes.")
    args = parser.parse_args()
    lab = ROOT / ".work/SampleLab"
    if lab.resolve() != lab or not (lab / "ProjectSettings/ProjectVersion.txt").is_file():
        raise ValueError("Create a clean SampleLab URP project first.")
    names = ["Profile", "Detail", "Sketch", "MatrixBoard"]
    files = [n + "Probe.cs" for n in names] + ["PolySpecs.HostLab.asmdef"]
    inputs = {f: (ROOT / "Validation/Runtime" / f).read_bytes() for f in files}
    verify_inputs(lab / "Assets/HostLab", inputs, files, args.check)
    if not args.local_only:
        stage("QualityLab", "performance.lock.json", ["TierProbe.cs", "PolySpecs.QualityLab.asmdef"], args.check)
        names.append("Tiers")
    for name in names:
        for category, folder, suffix in [("Editor", "AgentScripts", "Trials.cs"), ("Interop", "Inputs", "Trace.js")]:
            path = lab / folder / (name + suffix)
            if path.resolve() != path:
                raise ValueError("Unexpected trial location")
            data = (ROOT / "Validation" / category / path.name).read_bytes()
            if not args.check:
                path.parent.mkdir(exist_ok=True)
                if not path.exists() or path.read_bytes() != data:
                    path.write_bytes(data)
            if path.read_bytes() != data:
                raise ValueError("Restage " + path.name)
    print(len(names), "performance trials ready.")


if __name__ == "__main__":
    main()
