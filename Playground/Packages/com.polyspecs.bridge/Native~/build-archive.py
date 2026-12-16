#!/usr/bin/env python3
"""Rebuild the optional UnityFS compression and Hash128 modules on Apple silicon."""
import argparse
import gzip
import hashlib
import io
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
LZ4 = ("https://codeload.github.com/lz4/lz4/tar.gz/refs/tags/v1.10.0",
       "537512904744b35e232912055ccf8ec66d768639ff3abe5788d90d792ec5f48b")
SEVEN = ("https://codeload.github.com/ip7z/7zip/tar.gz/refs/tags/25.01",
         "8772e4ef86540c98bf4c23a6d9e13b3a25794d4bb30986ef0b1b9f20075b34c9")
SPOOKY = {"SpookyV2.h": "db9d38c9a7feac97e58a7aa3a08125d2d749c6596bac82a867440b732db7b60e",
          "SpookyV2.cpp": "fac71fd47d381ae67de0e9e0bebeebc86712c9cae313823661842b3d7265bf92"}


def fetch(url, sha, decompress=False):
    data = subprocess.check_output(["curl", "-fsSL", "--max-time", "90", "--proto", "=https",
                                    "--max-filesize", "8388608", url])
    if decompress and data.startswith(b"\x1f\x8b"):
        data = gzip.decompress(data)
    if hashlib.sha256(data).hexdigest() != sha:
        raise RuntimeError("Source checksum mismatch for " + url)
    return data


def sources(root):
    root.mkdir(exist_ok=True)
    for origin, folder, files in [
            (LZ4, "lz4-1.10.0/lib/", "lz4.c lz4.h LICENSE"),
            (SEVEN, "7zip-25.01/C/", "LzmaDec.c LzmaDec.h Precomp.h 7zTypes.h Compiler.h CpuArch.h")]:
        with tarfile.open(fileobj=io.BytesIO(fetch(*origin))) as archive:
            for name in files.split():
                member = archive.getmember(folder + name)
                if not member.isfile():
                    raise ValueError(name)
                (root / name).write_bytes(archive.extractfile(member).read())
    for name, digest in SPOOKY.items():
        data = fetch("https://burtleburtle.net/bob/c/" + name, digest, True)
        # Keep unaligned byte input defined for all native targets.
        data = data.replace(b"#define ALLOW_UNALIGNED_READS 1", b"#define ALLOW_UNALIGNED_READS 0")
        (root / name).write_bytes(data)


def build(ndk, jobs, output):
    with tempfile.TemporaryDirectory(prefix="polyspecs-archive-") as temporary:
        root = Path(temporary)
        source = root / "source"
        sources(source)
        outputs = {source / "LICENSE": output / "Tools~/lz4-LICENSE.txt"}
        for platform_name, suffix in [("Tests", None), ("Clang", "so"), ("Simulator-macOS", "dylib")]:
            folder = root / platform_name
            options = ["-DARCHIVE_SOURCES=" + str(source), "-DCMAKE_BUILD_TYPE=MinSizeRel"]
            if suffix:
                preset = ndk / ("SpecsNDK-Toolchain-" + platform_name + ".cmake")
                options.append("-DCMAKE_TOOLCHAIN_FILE=" + str(preset))
            subprocess.run(["cmake", "-S", HERE / "archive", "-B", folder, *options], check=True)
            subprocess.run(["cmake", "--build", folder, "--parallel", str(jobs)], check=True)
            if suffix:
                name = "libpolyspecsarchive." + suffix
                outputs[folder / name] = output / "Native~/prebuilt" / name
            else:
                subprocess.run([folder / "archive_tests"], check=True)
        for src, dst in outputs.items():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src, dst)
            print(dst.name, dst.stat().st_size, hashlib.sha256(dst.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ndk", type=Path, default=Path.home() / "SpecsNDK/ndk")
    parser.add_argument("--output", type=Path, default=HERE.parent)
    parser.add_argument("--jobs", type=int, default=3)
    args = parser.parse_args()
    if platform.system() != "Darwin" or platform.machine() != "arm64" or args.jobs < 1:
        raise SystemExit("Use an Apple silicon Mac and one or more jobs.")
    build(args.ndk.resolve(), args.jobs, args.output.resolve())
