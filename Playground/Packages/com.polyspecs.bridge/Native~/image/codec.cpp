#include "codec.hpp"
#include <cmath>
#include "lodepng.h"

namespace {
// Cap decoder scratch memory in addition to validating dimensions. Progressive
// JPEGs may need several coefficient buffers even when the output fits.
struct alignas(std::max_align_t) Scratch { size_t bytes; };
constexpr size_t MaxScratch = 64 * 1024 * 1024;
thread_local size_t outstanding = 0;
void* imageResize(void* data, size_t n) {
    auto old = data ? static_cast<Scratch*>(data) - 1 : nullptr;
    const size_t prior = old ? old->bytes : 0;
    const size_t available = MaxScratch - (outstanding - prior);
    if (n > available || sizeof(Scratch) > available - n) return nullptr;
    const size_t total = sizeof(Scratch) + n;
    auto next = static_cast<Scratch*>(std::realloc(old, total));
    if (!next) return nullptr;
    next->bytes = total;
    outstanding = outstanding - prior + total;
    return next + 1;
}
void* imageAlloc(size_t n) { return imageResize(nullptr, n); }
void imageFree(void* data) {
    if (data) {
        auto p = static_cast<Scratch*>(data) - 1;
        outstanding -= p->bytes;
        std::free(p);
    }
}
}
// LodePNG grows its compressed input, scanlines and output independently.
// Budget the total, including allocation headers. Keep the individual limit.
void* lodepng_malloc(size_t n) {
    return n <= 32 * 1024 * 1024 ? imageAlloc(n) : nullptr;
}
void* lodepng_realloc(void* p, size_t n) {
    return n <= 32 * 1024 * 1024 ? imageResize(p,n) : nullptr;
}
void lodepng_free(void* p) { imageFree(p); }

#define STBI_ONLY_JPEG
#define STBI_NO_STDIO
#define STBI_NO_HDR
#define STBI_NO_LINEAR
#define STBI_NO_FAILURE_STRINGS
#define STBI_MAX_DIMENSIONS 8192
#define STBI_MALLOC imageAlloc
#define STBI_REALLOC imageResize
#define STBI_FREE imageFree
#define STB_IMAGE_STATIC
#define STB_IMAGE_IMPLEMENTATION
#include "stb_image.h"
#define STBI_WRITE_NO_STDIO
#define STBIW_MALLOC imageAlloc
#define STBIW_REALLOC imageResize
#define STBIW_FREE imageFree
#define STB_IMAGE_WRITE_STATIC
#define STB_IMAGE_WRITE_IMPLEMENTATION
#include "stb_image_write.h"
#define STB_DXT_IMPLEMENTATION
#define STB_DXT_STATIC
#include "stb_dxt.h"

namespace ps::image {
namespace {
using Block = std::unique_ptr<uint8_t, decltype(&imageFree)>;

struct Png {
    LodePNGState state;
    Png() { lodepng_state_init(&state); }
    ~Png() { lodepng_state_cleanup(&state); }
    Png(const Png&) = delete;
    Png& operator=(const Png&) = delete;
};

void flip(const Request& p, const uint8_t* input, uint8_t* output) {
    const auto row = p.row();
    for (int y = 0; y < p.height; ++y) {
        const auto src = input + row * (p.height - y - 1);
        const auto dst = output + row * y;
        if (p.stride == 2) {
            // PNG stores 16-bit samples in network byte order.
            for (size_t i = 0; i < row; i += 2) {
                dst[i] = src[i+1];
                dst[i+1] = src[i];
            }
        } else std::memcpy(dst, src, row);
    }
}

bool encodePng(const Request& p, Source input, Buffer& output) {
    if (p.stride > 2) return false;
    Buffer top;
    if (!top.resize(p.size())) return false;
    flip(p, input.data(), top.data);
    Png png;
    auto& s = png.state;
    auto& color = s.info_png.color;
    s.encoder.auto_convert = 0;
    color.colortype = s.info_raw.colortype =
        p.channels == 1 ? LCT_GREY : p.channels == 3 ? LCT_RGB : LCT_RGBA;
    color.bitdepth = s.info_raw.bitdepth = p.stride * 8;
    uint8_t* bytes = nullptr;
    size_t n = 0;
    const auto err = lodepng_encode(&bytes, &n, top.data, p.width, p.height, &s);
    Block owned(bytes, imageFree);
    if (err || !n || !bytes) return false;
    output.append(bytes, n);
    return !output.failed;
}

uint32_t be32(const uint8_t* p) {
    return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) | (uint32_t(p[2]) << 8) | p[3];
}

// The legacy option only affects tagged images. Decode no embedded text,
// profiles or thumbnails. Read a validated gAMA before the first data block.
double pngGamma(Source input) {
    for (size_t off = 8; off + 12 <= input.size();) {
        const auto chunk = input.data() + off;
        const size_t n = be32(chunk);
        if (n > input.size() - off - 12 || !std::memcmp(chunk+4, "IDAT", 4)) break;
        if (n == 4 && !std::memcmp(chunk+4, "gAMA", 4) &&
                be32(chunk+12) == lodepng_crc32(chunk+4, 8))
            return be32(chunk+8) / 100000.0;
        off += n + 12;
    }
    return 0;
}

bool decodePng(Request& p, Source input, Buffer& output) {
    Png png;
    auto& s = png.state;
    unsigned width = 0, height = 0;
    if (lodepng_inspect(&width, &height, &s, input.data(), input.size()) ||
        width > Edge || height > Edge) return false;
    p.width = int(width);
    p.height = int(height);
    p.stride = 1;
    p.channels = 4;
    p.detected = PNG;
    if (!p.valid()) return false;
    s.info_raw.colortype = LCT_RGBA;
    s.info_raw.bitdepth = 8;
    s.decoder.zlibsettings.max_output_size = 2 * p.size() + 8 * p.height + 16;
    uint8_t* pixels = nullptr;
    const auto err = lodepng_decode(&pixels, &width, &height, &s, input.data(), input.size());
    Block owned(pixels, imageFree);
    if (err || !pixels || width != unsigned(p.width) || height != unsigned(p.height) ||
        !output.resize(p.size())) return false;
    const double gamma = p.option ? pngGamma(input) : 0;
    uint8_t table[256];
    for (int i = 0; i < 256; ++i)
        table[i] = gamma > 0 ? uint8_t(0.5 + 255 * std::pow(i / 255.0, 0.5 / gamma)) : uint8_t(i);
    // Convert byte order during the vertical flip. Raw GetPixelData views
    // must expose the leading alpha byte, including for opaque PNGs.
    const size_t row = p.row();
    for (int y = 0; y < p.height; ++y) {
        const uint8_t* src = pixels + row * (p.height - y - 1);
        auto dst = output.data + row * y;
        for (size_t x = 0; x < row; x += 4) {
            dst[x] = src[x+3];
            dst[x+1] = table[src[x]];
            dst[x+2] = table[src[x+1]];
            dst[x+3] = table[src[x+2]];
        }
    }
    return true;
}

bool decodeJpeg(Request& p, Source input, Buffer& output) {
    int x = 0, y = 0, n = 0;
    if (!stbi_info_from_memory(input.data(), int(input.size()), &x, &y, &n)) return false;
    p.width = x;
    p.height = y;
    p.stride = 1;
    p.channels = 3;
    p.detected = JPEG;
    if (!p.valid()) return false;
    std::unique_ptr<uint8_t, decltype(&imageFree)> pixels(
        stbi_load_from_memory(input.data(), int(input.size()), &x, &y, &n, 3), imageFree);
    if (!pixels || x != p.width || y != p.height || !output.resize(p.size())) return false;
    flip(p, pixels.get(), output.data);
    return true;
}

bool encodeJpeg(const Request& p, Source input, Buffer& output) {
    if (p.stride != 1) return false;
    Buffer top;
    if (!top.resize(p.size())) return false;
    flip(p, input.data(), top.data);
    return stbi_write_jpg_to_func([](void* b, void* data, int n) {
        static_cast<Buffer*>(b)->append(data, size_t(n));
    }, &output, p.width, p.height, p.channels, top.data, std::clamp(p.option, 1, 100)) != 0;
}

bool compressBlocks(const Request& p, Source input, Buffer& output) {
    const int format = p.option & 255;
    const bool alpha = format == 12;
    const int mode = (p.option & 256) ? STB_DXT_HIGHQUAL : STB_DXT_NORMAL;
    if (p.stride != 1 || (p.option & ~511) ||
        (format != 10 && format != 12 && format != 26 && format != 27) ||
        p.channels != (format == 26 ? 1 : format == 27 ? 2 : 4)) return false;
    const size_t bytes = alpha || format == 27 ? 16 : 8;
    const int cols = (p.width + 3)/4, rows = (p.height + 3)/4;
    if (!output.resize(bytes * cols * rows)) return false;
    for (int y = 0; y < rows; ++y) for (int x = 0; x < cols; ++x) {
        // Replicate the last valid texel into the padding of partial blocks.
        uint8_t block[64];
        for (int i = 0; i < 16; ++i) {
            const int u = std::min(p.width - 1, x*4 + i%4);
            const int v = std::min(p.height - 1, y*4 + i/4);
            std::memcpy(block + p.channels*i,
                        input.data() + p.channels*(v*p.width + u), p.channels);
        }
        auto dst = output.data + bytes*(y*cols + x);
        if (format == 26) stb_compress_bc4_block(dst, block);
        else if (format == 27) stb_compress_bc5_block(dst, block);
        else stb_compress_dxt_block(dst, block, alpha, mode);
    }
    return true;
}

bool encodeTga(const Request& p, Source input, Buffer& output) {
    if (p.stride != 1 || !output.resize(18 + input.size())) return false;
    auto header = output.data;
    std::memset(header, 0, 18);
    header[2] = p.channels == 1 ? 3 : 2;
    header[12] = uint8_t(p.width);
    header[13] = uint8_t(p.width >> 8);
    header[14] = uint8_t(p.height);
    header[15] = uint8_t(p.height >> 8);
    header[16] = uint8_t(8 * p.channels);
    header[17] = p.channels == 4 ? 8 : 0;
    auto dst = header + 18;
    std::memcpy(dst, input.data(), input.size());
    if (p.channels > 1)
        for (size_t i = 0; i < input.size(); i += p.channels) std::swap(dst[i], dst[i+2]);
    return true;
}
}

#ifdef POLYSPECS_IMAGE_TESTS
size_t usedScratch() { return outstanding; }
#endif

bool convert(Request& plan, Source input, Buffer& output) {
    if (output.size || output.failed || input.empty() || input.size() > File) return false;
    auto p = plan;
    p.detected = p.kind;
    bool ok = false;
    if (p.kind == Load) {
        if (input.size() < 4) return false;
        if (be32(input.data()) == 0x89504e47) ok = decodePng(p, input, output);
        else if (input[0] == 0xff && input[1] == 0xd8) ok = decodeJpeg(p, input, output);
        else if (be32(input.data()) == 0x762f3101) ok = decodeExr(p, input, output);
        if (!ok || !p.valid() || output.size != p.size()) return false;
    } else {
        if (!p.valid() || input.size() != p.size()) return false;
        switch (p.kind) {
            case PNG: ok = encodePng(p, input, output); break;
            case JPEG: ok = encodeJpeg(p, input, output); break;
            case TGA: ok = encodeTga(p, input, output); break;
            case EXR: ok = encodeExr(p, input, output); break;
            case Blocks: ok = compressBlocks(p, input, output); break;
            default: return false;
        }
    }
    if (!ok || output.failed || !output.size || output.size > File) return false;
    p.count = int32_t(output.size);
    plan = p;
    return true;
}
}
