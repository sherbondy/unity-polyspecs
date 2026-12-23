#pragma once
#include <cstdint>
#include <span>

namespace ps::navigation {
// Buffers carry little-endian float32 values on all supported platforms.
// Input format 1 requests coarse geometry. Formats 3 and 4 add standard
// and dense height sampling, respectively. In all three cases the output
// begins with [format, vertex count, triangle count], XYZ triples and
// [a,b,c,area] records. Each 10-float detail record that follows contains
// the first vertex index of its polygon and three XYZ points.
// Return a negative diagnostic on malformed or over-budget input, otherwise
// the total number of output floats, including the header. A small destination
// stays unchanged and the caller may retry with exactly that capacity.
int bake(std::span<const std::uint8_t> source, std::span<std::uint8_t> destination);
}
