#pragma once
#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <span>

namespace ps::image {
// This limit also applies to a single texture's CPU storage in pixels.js.
// Allow for headers and incompressible blocks in an encoded file.
constexpr size_t Pixels = 16 * 1024 * 1024;
constexpr size_t File = 20 * 1024 * 1024;
constexpr int Edge = 8192;
enum Kind : int32_t { Load, PNG, JPEG, TGA, EXR, Blocks };
using Source = std::span<const uint8_t>;

// Image data at the JS boundary is interleaved, bottom row first. Stride is
// the number of bytes per component (1 UNorm8, 2 UNorm16, 4 float).
// Load returns Unity's raw storage (PNG ARGB32, JPEG RGB24, EXR RGBAFloat).
// Encoding and block compression expect R, RG, RGB or RGBA samples.
struct Request {
    int32_t kind, width, height, channels, stride, option, count, detected;
    bool valid() const {
        return width > 0 && width <= Edge && height > 0 && height <= Edge &&
            (channels == 1 || channels == 3 || channels == 4 || (kind == Blocks && channels == 2)) &&
            (stride == 1 || stride == 2 || stride == 4) && size() <= Pixels;
    }
    size_t row() const { return size_t(width) * channels * stride; }
    size_t size() const { return row() * height; }
};
static_assert(sizeof(Request) == 8 * sizeof(int32_t));

class Buffer {
    size_t capacity = 0;
public:
    uint8_t* data = nullptr;
    size_t size = 0;
    bool failed = false;
    Buffer() = default;
    Buffer(const Buffer&) = delete;
    Buffer& operator=(const Buffer&) = delete;
    ~Buffer(){ std::free(data); }
    bool reserve(size_t n) {
        if (failed || n > File) { failed = true; return false; }
        if (n <= capacity) return true;
        void* p = std::realloc(data, n);
        if (!p) { failed = true; return false; }
        data = static_cast<uint8_t*>(p);
        capacity = n;
        return true;
    }
    bool resize(size_t n) {
        if (!reserve(n)) return false;
        size = n;
        return true;
    }
    void append(const void* p, size_t n) {
        if (failed || !n) return;
        if (n > File - size) { failed = true; return; }
        if (size + n > capacity && !reserve(std::min(File, std::max(2*capacity + 256, size+n)))) return;
        std::memcpy(data + size, p, n);
        size += n;
    }
    Source bytes() const { return {data, size}; }
};

// All library-owned allocations, including scratch buffers, are separate
// from user-provided typed arrays. Nothing escapes a failed conversion.
#ifdef POLYSPECS_IMAGE_TESTS
size_t usedScratch();
void setScratchCeiling(size_t bytes);
#endif
bool convert(Request&, Source, Buffer&);
bool encodeJpeg(const Request&, Source, Buffer&);
bool decodeJpeg(Request&, Source, Buffer&);
bool encodeExr(const Request&, Source, Buffer&);
bool decodeExr(Request&, Source, Buffer&);
}
