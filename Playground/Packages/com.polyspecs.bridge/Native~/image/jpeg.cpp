#include "codec.hpp"
#include <csetjmp>
#include <cstdio>
#include <jpeglib.h>

// This software is based in part on the work of the Independent JPEG Group.
namespace ps::image {
namespace {
// libjpeg's default fatal error handler calls exit(). Keep jumps inside the
// C codec call, with all persistent state owned by its caller. No C++ resource
// or modified automatic local is accessed across a longjmp.
struct Errors : jpeg_error_mgr {
    std::jmp_buf recovery;
    explicit Errors(j_common_ptr info) {
        info->err = jpeg_std_error(this);
        error_exit = [](j_common_ptr c) {
            std::longjmp(static_cast<Errors*>(c->err)->recovery, 1);
        };
        emit_message = [](j_common_ptr c, int level) {
            // In particular, never accept an EOI synthesized after a short read.
            if (level < 0) c->err->error_exit(c);
        };
    }
};

// A bounded destination also prevents libjpeg from doubling a contiguous
// output allocation beyond our per-file limit while writing noisy images.
struct Destination : jpeg_destination_mgr {
    Buffer& output;
    JOCTET bytes[4096];
    void commit(j_compress_ptr c, size_t count) {
        output.append(bytes, count);
        if (output.failed) c->err->error_exit(reinterpret_cast<j_common_ptr>(c));
        reset();
    }
    void reset() {
        next_output_byte = bytes;
        free_in_buffer = sizeof(bytes);
    }
    explicit Destination(Buffer& buffer) : output(buffer) {
        init_destination = [](j_compress_ptr c) { static_cast<Destination*>(c->dest)->reset(); };
        empty_output_buffer = [](j_compress_ptr c) -> boolean {
            // The entropy writer holds its own cursor. free_in_buffer need
            // not be synchronized until term_destination.
            auto d = static_cast<Destination*>(c->dest);
            d->commit(c, sizeof(d->bytes));
            return TRUE;
        };
        term_destination = [](j_compress_ptr c) {
            auto d = static_cast<Destination*>(c->dest);
            d->commit(c, sizeof(d->bytes) - d->free_in_buffer);
        };
    }
};

bool writeRows(jpeg_compress_struct& c, Errors& error, Destination& dst,
               const Request& p, Source in) {
    if (setjmp(error.recovery)) return false;
    jpeg_create_compress(&c);
    c.dest = &dst;
    c.image_width = p.width;
    c.image_height = p.height;
    c.input_components = p.channels;
    c.in_color_space = p.channels == 1 ? JCS_GRAYSCALE : p.channels == 3 ? JCS_RGB : JCS_EXT_RGBA;
    jpeg_set_defaults(&c);
    // Unity keeps the default 4:2:0 sampling even at quality 100.
    c.dct_method = JDCT_ISLOW;
    jpeg_set_quality(&c, std::clamp(p.option, 1, 100), TRUE);
    jpeg_start_compress(&c, TRUE);
    while (c.next_scanline < c.image_height) {
        JSAMPROW row = const_cast<JSAMPROW>(in.data() + p.row() * (c.image_height - 1 - c.next_scanline));
        if (jpeg_write_scanlines(&c, &row, 1) != 1) return false;
    }
    jpeg_finish_compress(&c);
    return !dst.output.failed;
}

bool readRows(jpeg_decompress_struct& c, Errors& error, jpeg_progress_mgr& progress,
              Request& p, Source in, Buffer& out) {
    if (setjmp(error.recovery)) return false;
    jpeg_create_decompress(&c);
    // Bound the number of progressive scans in addition to the size of the
    // coefficients in memory. An invalid stream cannot request a backing file.
    progress.progress_monitor = [](j_common_ptr ctx) {
        if (reinterpret_cast<j_decompress_ptr>(ctx)->input_scan_number > 500)
            ctx->err->error_exit(ctx);
    };
    c.progress = &progress;
    jpeg_mem_src(&c, in.data(), static_cast<unsigned long>(in.size()));
    if (jpeg_read_header(&c, TRUE) != JPEG_HEADER_OK || c.data_precision != 8) return false;
    p.width = int(c.image_width);
    p.height = int(c.image_height);
    p.stride = 1;
    p.channels = 3;
    p.detected = JPEG;
    if (!p.valid()) return false;
    const bool ink = c.jpeg_color_space == JCS_CMYK || c.jpeg_color_space == JCS_YCCK;
    c.out_color_space = ink ? JCS_CMYK : JCS_RGB;
    c.dct_method = JDCT_ISLOW;
    if (!jpeg_start_decompress(&c) || c.output_width != c.image_width ||
        c.output_height != c.image_height || c.output_components != (ink ? 4 : 3) ||
        !out.resize(p.size())) return false;
    auto ctx = reinterpret_cast<j_common_ptr>(&c);
    JSAMPROW cmyk = ink ? c.mem->alloc_sarray(ctx, JPOOL_IMAGE, 4 * c.image_width, 1)[0] : nullptr;
    while (c.output_scanline < c.output_height) {
        uint8_t* dst = out.data + p.row() * (c.output_height - 1 - c.output_scanline);
        JSAMPROW row = ink ? cmyk : dst;
        if (jpeg_read_scanlines(&c, &row, 1) != 1) return false;
        if (ink) {
            // Adobe stores inverted CMYK components.
            int invert = c.saw_Adobe_marker ? 0 : 255;
            for (int x = 0; x < p.width; ++x) {
                int k = cmyk[x*4+3] ^ invert;
                for (int i = 0; i < 3; ++i)
                    dst[x*3+i] = uint8_t(((cmyk[x*4+i] ^ invert) * k + 127) / 255);
            }
        }
    }
    return jpeg_finish_decompress(&c) != 0;
}
}

bool encodeJpeg(const Request& p, Source in, Buffer& out) {
    if (p.stride != 1) return false;
    jpeg_compress_struct c{};
    Errors error(reinterpret_cast<j_common_ptr>(&c));
    Destination dst(out);
    bool ok = writeRows(c, error, dst, p, in);
    jpeg_destroy_compress(&c);
    return ok;
}

bool decodeJpeg(Request& p, Source in, Buffer& out) {
    jpeg_decompress_struct c{};
    Errors error(reinterpret_cast<j_common_ptr>(&c));
    jpeg_progress_mgr progress{};
    bool ok = readRows(c, error, progress, p, in, out);
    jpeg_destroy_decompress(&c);
    return ok;
}
}
