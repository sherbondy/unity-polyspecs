#pragma once
#include <cstdint>
#include <span>

namespace ps::navigation {
// Buffers carry little-endian float32 values on all supported platforms.
// Return a negative diagnostic on malformed or over-budget input, otherwise
// the total number of output floats, including the header. A small destination
// stays unchanged and the caller may retry with exactly that capacity.
int bake(std::span<const std::uint8_t> source, std::span<std::uint8_t> destination);
}
