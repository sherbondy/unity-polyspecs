"""Stage published C# examples unchanged in a private SampleLab project."""
import argparse
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
ARTICLES = {"Objects": ("Pulse", "PulsePair"), "Compute": ("TriangleStrip", "GroupShift"),
            "Requests": ("WebRead", "SaveGame"), "Audio": ("DockCue",),
            "Generation": ("SeededField",), "UI": ("Signal", "ScreenPick"),
            "Rebinding": ("ControlPicker",), "Playables": ("RoutePreview", "LampPulse"),
            "Navigation": ("WalkToMarker",), "Cameras": ("GameMonitor",),
            "Terrain": ("Channel",), "RendererFeatures": ("HarborFade",),
            "Forms": ("PassengerCard",)}


def inputs():
    for article, names in ARTICLES.items():
        source = (ROOT / "Manual" / (article + ".md")).read_text()
        blocks = re.findall(r"```csharp\n(.*?)```", source, re.S)
        for name in names:
            match, = (c for c in blocks if "public sealed class " + name + " :" in c)
            yield "Assets/GuideSamples/" + name + ".cs", match.encode()
    yield "Assets/GuideSamples/GuidePickProbe.cs", (ROOT / "Validation/Runtime/GuidePickProbe.cs").read_bytes()
    yield "Assets/GuideSamples/GuideRebindProbe.cs", (ROOT / "Validation/Runtime/GuideRebindProbe.cs").read_bytes()
    yield "Assets/GuideSamples/GuideChannelProbe.cs", (ROOT / "Validation/Runtime/GuideChannelProbe.cs").read_bytes()
    yield "Assets/GuideSamples/GuideReadProbe.cs", (ROOT / "Validation/Runtime/GuideReadProbe.cs").read_bytes()
    for name in ("GuideReadTrace.js", "HarborTrace.js", "GuideChannelTrace.js", "BreakwaterTrace.js", "ChimeTrace.js", "EchoTrace.js", "UpdraftTrace.js", "FieldNotesTrace.js", "GlowbrookTrace.js", "RailTrace.js", "SkyDialTrace.js", "FerryDeskTrace.js", "PickerTrace.js", "PulseTrace.js", "TriangleTrace.js", "FieldTrace.js", "GuidePickTrace.js"):
        yield "Inputs/" + name, (ROOT / "Validation/Interop" / name).read_bytes()
    yield "Inputs/seed-reference.json", (ROOT / "Validation/Fixtures/seed/reference.json").read_bytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare only, without writing to SampleLab.")
    parser.add_argument("--project", choices=(".work/Unity67/SampleLab", ".work/SampleLab"),
                        default=".work/Unity67/SampleLab", help="Private Unity project for the current SDK or the retained comparison.")
    args = parser.parse_args()
    project = ROOT / args.project
    if project.resolve() != project or not (project / "ProjectSettings/ProjectVersion.txt").is_file():
        parser.error("Expected a private Unity project in " + args.project)
    prepared = list(inputs())
    for rel, source in prepared:
        target = project / rel
        if target.resolve() != target or (target.exists() and target.read_bytes() != source):
            parser.error("Check for local changes in " + rel)
        if args.check and not target.is_file():
            parser.error("Missing " + rel)
    for rel, source in prepared:
        target = project / rel
        if not args.check and not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as out:
                out.write(source)
    print(sum(map(len, ARTICLES.values())), "guide scripts and the comparison inputs verified.")


if __name__ == "__main__":
    main()
