#include "codec.hpp"
#include "exr.h"

namespace ps::image {
namespace {
// The reader and writer receive a per-call allocator. The codec runs
// synchronously with the thread and filesystem backends disabled.
struct Budget {
    static constexpr size_t Limit = 48 * 1024 * 1024;
    struct alignas(std::max_align_t) Block { size_t bytes; };
    size_t used = 0;
    static void* take(void* ctx, size_t n) {
        auto& b = *static_cast<Budget*>(ctx);
        if (n > Limit - b.used || sizeof(Block) > Limit - b.used - n) return nullptr;
        auto m = static_cast<Block*>(std::malloc(sizeof(Block) + n));
        if (!m) return nullptr;
        m->bytes = n + sizeof(Block);
        b.used += m->bytes;
        return m + 1;
    }
    static void drop(void* ctx, void* ptr) {
        if (!ptr) return;
        auto m = static_cast<Block*>(ptr) - 1;
        static_cast<Budget*>(ctx)->used -= m->bytes;
        std::free(m);
    }
    exr_allocator alloc{this, take, drop};
};

struct Part {
    const exr_allocator* alloc;
    exr_part data{};
    ~Part() { exr_part_free(alloc, &data); }
};

exr_compression compression(int flags) {
    if (flags & 2) return EXR_COMPRESSION_ZIP;
    if (flags & 4) return EXR_COMPRESSION_RLE;
    if (flags & 8) return EXR_COMPRESSION_PIZ;
    return EXR_COMPRESSION_NONE;
}
}

bool encodeExr(const Request& p, Source input, Buffer& output) {
    if (p.stride != 4 || (p.option & ~15)) return false;
    const bool fp32 = (p.option & 1) != 0;
    const size_t n = size_t(p.width) * p.height;
    const size_t planeBytes = n * (fp32 ? 4 : 2);
    Buffer storage, line;
    if (!storage.resize(planeBytes * p.channels) || !line.resize(p.width * sizeof(float))) return false;
    auto values = reinterpret_cast<float*>(line.data);
    void* planes[4]{};
    exr_channel channels[4]{};
    const char* names = p.channels == 4 ? "ABGR" : p.channels == 3 ? "BGR" : "Y";
    for (int c = 0; c < p.channels; ++c) {
        auto& ch = channels[c];
        ch.name[0] = names[c];
        ch.x_sampling = ch.y_sampling = 1;
        ch.pixel_type = fp32 ? EXR_PIXEL_FLOAT : EXR_PIXEL_HALF;
        auto plane = storage.data + planeBytes * c;
        planes[c] = plane;
        for (int y = 0; y < p.height; ++y) {
            const auto row = input.data() + p.row() * (p.height - 1 - y);
            for (int x = 0; x < p.width; ++x) {
                int pos = (x + 1) * p.channels - 1 - c;
                std::memcpy(&values[x], row + 4 * pos, 4);
            }
            const auto start = size_t(y) * p.width;
            if (fp32) std::memcpy(plane + start * 4, values, line.size);
            else exr_float_to_half(values, reinterpret_cast<uint16_t*>(plane) + start, p.width);
        }
    }
    Budget b;
    exr_part part{};
    auto& h = part.header;
    h.part_type = EXR_PART_SCANLINE;
    h.compression = compression(p.option);
    h.line_order = EXR_LINEORDER_INCREASING_Y;
    h.data_window = h.display_window = {0, 0, p.width - 1, p.height - 1};
    h.pixel_aspect_ratio = h.screen_window_width = 1;
    h.num_channels = p.channels;
    h.channels = channels;
    part.width = p.width;
    part.height = p.height;
    part.images = planes;
    exr_image image{1, &part, b.alloc};
    void* data = nullptr;
    size_t bytes = 0;
    const auto result = exr_save_to_memory(&data, &bytes, &b.alloc, &image, h.compression);
    if (result != EXR_SUCCESS || !data || !bytes) {
        if (data) Budget::drop(&b, data);
        return false;
    }
    output.append(data, bytes);
    Budget::drop(&b, data);
    return !output.failed;
}

bool decodeExr(Request& p, Source input, Buffer& output) {
    Budget b;
    exr_reader* raw = nullptr;
    if (exr_reader_open_memory(input.data(), input.size(), &b.alloc, &raw) != EXR_SUCCESS ||
        !raw) return false;
    std::unique_ptr<exr_reader, decltype(&exr_reader_close)> reader(raw, exr_reader_close);
    if (exr_reader_parse_header(raw) != EXR_SUCCESS || exr_reader_num_parts(raw) != 1) return false;
    const auto* h = exr_reader_part_header(raw, 0);
    if (!h || (h->part_type != EXR_PART_SCANLINE && h->part_type != EXR_PART_TILED)) return false;
    const int count = h->num_channels;
    if (count != 1 && count != 3 && count != 4) return false;
    const auto& w = h->data_window;
    int64_t width = int64_t(w.max_x) - w.min_x + 1;
    int64_t height = int64_t(w.max_y) - w.min_y + 1;
    if (width <= 0 || height <= 0 || width > Edge || height > Edge) return false;
    p.width = int32_t(width);
    p.height = int32_t(height);
    p.channels = 4;
    p.stride = 4;
    p.detected = EXR;
    if (!p.valid()) return false;
    for (int c = 0; c < count; ++c) {
        const auto& ch = h->channels[c];
        if (ch.x_sampling != 1 || ch.y_sampling != 1) return false;
    }
    Part part{&b.alloc};
    auto& result = part.data;
    if (exr_reader_read_part(raw, 0, &result) != EXR_SUCCESS || result.is_deep ||
        result.width != width || result.height != height || !result.images ||
        result.header.num_channels != count) return false;
    Buffer line;
    if (!output.resize(p.size()) || !line.resize(width * sizeof(float))) return false;
    auto values = reinterpret_cast<float*>(line.data);
    auto dst = reinterpret_cast<float*>(output.data);
    std::fill_n(dst, p.size()/4, 1.f);
    // Unity reads planes in file order, including custom channel names.
    for (int c = 0; c < count; ++c) {
        const auto plane = result.images[c];
        if (!plane) return false;
        for (int y = 0; y < height; ++y) {
            const auto offset = size_t(y * width);
            switch (result.header.channels[c].pixel_type) {
            case EXR_PIXEL_FLOAT:
                std::memcpy(values, static_cast<const float*>(plane) + offset, line.size);
                break;
            case EXR_PIXEL_HALF:
                exr_half_to_float(static_cast<const uint16_t*>(plane) + offset, values, width);
                break;
            case EXR_PIXEL_UINT:
                for (int x = 0; x < width; ++x)
                    values[x] = float(static_cast<const uint32_t*>(plane)[offset + x]);
                break;
            default: return false;
            }
            auto row = dst + (height - y - 1) * width * 4;
            for (int x = 0; x < width; ++x, row += 4) {
                row[count-1-c] = values[x];
                if (count == 1) row[1] = row[2] = values[x];
            }
        }
    }
    return true;
}
}
