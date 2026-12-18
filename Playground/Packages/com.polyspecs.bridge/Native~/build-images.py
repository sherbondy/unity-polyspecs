#!/usr/bin/env python3
"""Build the optional ImageConversion module and run its native round trips."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
MODULE = HERE / "image"


def sources(root, local=None):
    # Only files in the checked manifest can enter the build, even when
    # reusing a checkout containing other variants of the codecs.
    wanted = {}
    command = ["curl", "-fsSL", "--fail-early", "--max-time", "90",
               "--proto", "=https", "--max-filesize", "8388608", "--retry", "2"]
    for group in json.loads((MODULE / "sources.json").read_text()):
        for name, digest in group["files"].items():
            rel = Path(group["prefix"] + name)
            dst = root / rel
            if rel.is_absolute() or ".." in rel.parts or dst in wanted:
                raise ValueError(name)
            wanted[dst] = digest
            dst.parent.mkdir(parents=True, exist_ok=True)
            if local:
                shutil.copyfile(local / rel, dst)
            else:
                command.extend(["-o", str(dst), group["origin"] + name])
    if not local:
        subprocess.run(command, check=True)
    for path, digest in wanted.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise RuntimeError("Source checksum mismatch for " + str(path.relative_to(root)))
    notice = []
    for name in ("stb_image.h", "stb_image_write.h", "stb_dxt.h"):
        code = (root / name).read_text()
        license_text = code.split("ALTERNATIVE A - MIT License", 1)[1].split("ALTERNATIVE B", 1)[0]
        notice.extend([name + " (MIT)", license_text.strip().rstrip("-").rstrip()])
    notice.append((root / "lodepng.h").read_text().split("*/", 1)[0].lstrip("/*\n").rstrip())
    for name in ("tinyexr/LICENSE", "tinyexr/NOTICE", "llvm/LICENSE.TXT"):
        notice.append((root / name).read_text().strip())
    (root / "images-LICENSE.txt").write_text("\n\n".join(notice) + "\n")


def build(ndk, jobs, output, source_dir, host):
    with tempfile.TemporaryDirectory(prefix="polyspecs-images-") as temporary:
        root = Path(temporary)
        source = root / "source"
        sources(source, source_dir)
        outputs = {source / "images-LICENSE.txt": output / "Tools~/images-LICENSE.txt"}
        targets = [("Tests", None)] if host else [("Tests", None), ("Clang", "so"), ("Simulator-macOS", "dylib")]
        for name, suffix in targets:
            folder = root / name
            options = ["-DIMAGE_SOURCES=" + str(source), "-DCMAKE_BUILD_TYPE=MinSizeRel"]
            if suffix:
                preset = ndk / ("SpecsNDK-Toolchain-" + name + ".cmake")
                options.append("-DCMAKE_TOOLCHAIN_FILE=" + str(preset))
            subprocess.run(["cmake", "-S", MODULE, "-B", folder, *options], check=True)
            subprocess.run(["cmake", "--build", folder, "--parallel", str(jobs)], check=True)
            if suffix:
                lib = "libpolyspecsimages." + suffix
                outputs[folder / lib] = output / "Native~/prebuilt" / lib
            else:
                subprocess.run([folder / "image_tests"], check=True)
                if host:
                    outputs = {folder / "image_tests": output / "image_tests"}
        for src, dst in outputs.items():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src, dst)
            print(dst.name, dst.stat().st_size, hashlib.sha256(dst.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ndk", type=Path, default=Path.home() / "SpecsNDK/ndk")
    parser.add_argument("--host", action="store_true", help="Run native tests and keep a host fixture driver")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--sources", type=Path, help="Use a local tree matching image/sources.json")
    parser.add_argument("--jobs", type=int, default=3)
    args = parser.parse_args()
    if args.host and not args.output:
        parser.error("Supply an output directory for the host fixture driver")
    if not args.host and (platform.system() != "Darwin" or platform.machine() != "arm64") or args.jobs < 1:
        raise SystemExit("Use an Apple silicon Mac and one or more jobs.")
    build(args.ndk.resolve(), args.jobs, (args.output or HERE.parent).resolve(), args.sources, args.host)
