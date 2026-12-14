"""Stage the public Addressables checks in a disposable SampleLab project."""
import argparse
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / ".work/SampleLab"


def inputs():
    guide = (ROOT / "Manual/LocalAssets.md").read_text()
    block, = re.findall(r"\x60\x60\x60csharp\n(.*?)\x60\x60\x60", guide, re.S)
    if "public sealed class CrateDelivery :" not in block:
        raise ValueError("Missing delivery sample")
    yield "Assets/AddressLab/CrateDelivery.cs", block.encode()
    groups = [
        ("Runtime", "Assets/AddressLab", ("AddressCrate.cs", "AddressTrial.cs", "AddressLookup.cs",
                                         "PolySpecs.AddressLab.asmdef", "QuayData.cs")),
        ("PlayMode", "Assets/AddressTests", ("AddressChecks.cs", "ResourceChecks.cs",
                                             "PolySpecs.AddressTests.asmdef")),
        ("Interop", "Inputs", ("AddressTrace.js", "LookupTrace.js", "QuayTrace.js", "DeliveryTrace.js"))
    ]
    for src, dst, files in groups:
        for name in files:
            yield dst + "/" + name, (ROOT / "Validation" / src / name).read_bytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Read only")
    args = parser.parse_args()
    if LAB.resolve() != LAB or not (LAB / "ProjectSettings/ProjectVersion.txt").is_file():
        parser.error("Expected a private Unity project in .work/SampleLab.")
    prepared = list(inputs())
    for relative, source in prepared:
        dst = LAB / relative
        if dst.resolve() != dst or (dst.exists() and dst.read_bytes() != source):
            parser.error("Check for local changes in " + relative)
        if args.check and not dst.is_file():
            parser.error("Missing " + relative)
    for relative, source in prepared:
        dst = LAB / relative
        if not args.check and not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            with dst.open("xb") as file:
                file.write(source)
    print("Checked", len(prepared), "local asset test inputs including CrateDelivery.cs.")


if __name__ == "__main__":
    main()
