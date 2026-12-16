#!/usr/bin/env python3
"""Rebuild the editor-only translator and both Specs NDK compute libraries on Apple silicon."""
import argparse
import concurrent.futures
import hashlib
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

HERE = Path(__file__).resolve().parent
CROSS_URL = "https://codeload.github.com/KhronosGroup/SPIRV-Cross/tar.gz/refs/tags/vulkan-sdk-1.4.321.0"
CROSS_HASH = "6037555620c27105bf1d4068a6eeb4b0d7953630d556a1ca9799dfe06fd2fb68"
DXC = "https://raw.githubusercontent.com/microsoft/DirectXShaderCompiler/v1.8.2505.1/"
HEADERS = {
    "include/dxc/dxcapi.h": "1855295d3e9ed604a8f2b9dbd415a9d8f39f9e78b386f2f46fd00615da2cdfee",
    "include/dxc/WinAdapter.h": "645600f7d2c5496a2ea187d218568f202f8661dc5150b1da665302196940267f",
    "LICENSE.TXT": "27a49e35d1da96eba18fba54bc882667ff0ff8c0254f16f2b6e165d605ba7df8",
}
UNITS = "spirv_cross spirv_parser spirv_cross_parsed_ir spirv_cfg spirv_glsl spirv_msl".split()


def fetch(url, destination, sha):
    with urllib.request.urlopen(url, timeout=90) as response:
        data = response.read(64 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != sha:
        raise RuntimeError("Source checksum mismatch for " + destination.name)
    destination.write_bytes(data)


def sources(root):
    cross = root / "cross"
    cross.mkdir()
    archive = root / "cross.tgz"
    fetch(CROSS_URL, archive, CROSS_HASH)
    # Extract regular source files only. Do not run upstream build scripts.
    with tarfile.open(archive) as source:
        for member in source:
            path = Path(member.name)
            if not member.isfile() or len(path.parts) < 2:
                continue
            if len(path.parts) == 2 and path.suffix in {".cpp", ".hpp", ".h"}:
                (cross / path.name).write_bytes(source.extractfile(member).read())
            if path.parts[1:] == ("LICENSES", "MIT.txt"):
                (cross / "MIT.txt").write_bytes(source.extractfile(member).read())
    dxc = root / "dxc"
    dxc.mkdir()
    for name, digest in HEADERS.items():
        fetch(DXC + name, dxc / Path(name).name, digest)
    notices = sorted({line.strip()[2:] for file in cross.iterdir() if file.suffix != ".txt"
                      for line in file.read_text(encoding="utf-8").splitlines()
                      if line.strip().startswith("* Copyright ")})
    notices.append("Copyright 2014-2024 The Khronos Group Inc.")
    license_text = (cross / "MIT.txt").read_text().replace(" Copyright (c) <year> <copyright holders>",
                                                           "\n\n" + "\n".join(notices))
    (root / "spirv-cross-LICENSE.txt").write_text(license_text)
    shutil.copyfile(dxc / "LICENSE.TXT", root / "dxc-headers-LICENSE.txt")


def host(root, jobs):
    common = ["clang++", "-std=c++17", "-DNDEBUG", "-fvisibility=hidden", "-fvisibility-inlines-hidden",
              "-ffunction-sections", "-fdata-sections", "-mmacosx-version-min=13.0",
              "-ffile-prefix-map=" + str(HERE) + "=PolySpecs"]
    def build(unit):
        subprocess.run(common + ["-Os", "-c", unit + ".cpp", "-o", unit + ".o"],
                       cwd=root / "cross", check=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as workers:
        list(workers.map(build, UNITS))
    subprocess.run(["ar", "rcs", "cross.a", *["cross/" + k + ".o" for k in UNITS]], cwd=root, check=True)
    subprocess.run(common + ["-Oz", "-Icross", "-Idxc", HERE / "compute/compiler.cpp", "cross.a",
                   "-Wl,-dead_strip", "-Wl,-x", "-o", "polycompute"], cwd=root, check=True)


def build(ndk, jobs, output):
    with tempfile.TemporaryDirectory(prefix="polyspecs-compute-") as temporary:
        root = Path(temporary)
        sources(root)
        host(root, jobs)
        outputs = {root / "polycompute": output / "Native~/prebuilt/host/polycompute"}
        for toolchain, suffix in [("Clang", "so"), ("Simulator-macOS", "dylib")]:
            preset = ndk / ("SpecsNDK-Toolchain-" + toolchain + ".cmake")
            folder = root / toolchain
            subprocess.run(["cmake", "-S", HERE / "compute", "-B", folder,
                            "-DCMAKE_TOOLCHAIN_FILE=" + str(preset), "-DCMAKE_BUILD_TYPE=MinSizeRel"], check=True)
            subprocess.run(["cmake", "--build", folder, "--parallel", str(jobs)], check=True)
            name = "libpolyspecscompute." + suffix
            outputs[folder / name] = output / "Native~/prebuilt" / name
        for name in ["spirv-cross-LICENSE.txt", "dxc-headers-LICENSE.txt"]:
            outputs[root / name] = output / "Tools~" / name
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
        parser.error("Run on Apple silicon macOS with at least one worker")
    build(args.ndk.resolve(), args.jobs, args.output.resolve())
