"""Stage pinned XRI focus, control and socket comparisons in the private SampleLab project."""
from argparse import ArgumentParser
from component_lab import ROOT, stage


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    lab = ROOT / ".work/SampleLab"
    for name in ("Control", "Socket", "Focus"):
        stem = name if name == "Focus" else name+"s"
        stage(name+"Lab", stem.lower()+".lock.json",
              [name+"Rig.cs", name+"Readout.cs", "PolySpecs."+name+"Lab.asmdef"], args.check,
              [name+"Checks.cs", "PolySpecs."+name+"Tests.asmdef"])
        files = [("Editor", "AgentScripts", stem+"Trials.cs"), ("Interop", "Inputs", stem+"Trace.js")]
        if name == "Socket":
            files.append(("Editor", "AgentScripts", "SocketFixture.cs"))
        for category, folder, filename in files:
            output = lab / folder / filename
            if output.resolve() != output:
                raise ValueError("Unexpected trial location")
            data = (ROOT / "Validation" / category / filename).read_bytes()
            if not args.check:
                output.parent.mkdir(exist_ok=True)
                if not output.is_file() or output.read_bytes() != data:
                    output.write_bytes(data)
            if output.read_bytes() != data:
                raise ValueError("Restage "+filename)
    print("Run SocketFixture.cs before the SocketChecks Play Mode test.")


if __name__ == "__main__":
    main()
