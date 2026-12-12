#!/bin/sh
set -eu
src=$(cd "$(dirname "$0")" && pwd)
ndk=${SPECS_NDK:-"$HOME/SpecsNDK/ndk"}
out=${1:-"$src/build"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
cmake -S "$src" -B "$out/host" -DCMAKE_BUILD_TYPE=Release
cmake --build "$out/host" --parallel
ctest --test-dir "$out/host" --output-on-failure
for target in Clang Simulator-macOS; do
    if [ "$target" = Simulator-macOS ] && [ "$(uname -s)" != Darwin ]; then continue; fi
    cmake -S "$src" -B "$out/$target" -DCMAKE_TOOLCHAIN_FILE="$ndk/SpecsNDK-Toolchain-$target.cmake" -DCMAKE_BUILD_TYPE=MinSizeRel
    cmake --build "$out/$target" --parallel
    cp "$out/$target"/libpolyspecs.* "$out/"
done
file "$out"/libpolyspecs.*
