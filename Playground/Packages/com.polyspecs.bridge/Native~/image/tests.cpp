#include "codec.hpp"
#include <cmath>
#include <cstdio>
#include <vector>

namespace {
using namespace ps::image;
#define CHECK(x) do { if (!(x)) { std::fprintf(stderr, "image check failed at line %d: %s\n", __LINE__, #x); std::abort(); } } while (false)
Request write(Kind kind, int w, int h, int n, int s, int option, Source data, Buffer& file) {
    Request plan{kind, w, h, n, s, option};
    CHECK(convert(plan, data, file));
    CHECK(plan.count == int(file.size) && plan.detected == kind && file.size > 18);
    return plan;
}

void roundTrip(int channels, int stride) {
    const int w = 19, h = 37;
    std::vector<uint8_t> pixels(w*h*channels*stride);
    for (size_t i = 0; i < pixels.size(); ++i) pixels[i] = uint8_t(37*i + 11*(i/stride));
    Buffer file, decoded;
    write(PNG, w, h, channels, stride, 0, pixels, file);
    CHECK(file.data[24] == 8*stride && file.data[25] == (channels == 1 ? 0 : channels == 3 ? 2 : 6));
    Request p{};
    CHECK(convert(p, file.bytes(), decoded));
    CHECK(p.width == w && p.height == h && p.detected == PNG && p.channels == 4);
    for (int i = 0; i < w*h; ++i) {
        for (int c = 0; c < 4; ++c) {
            int expected = (c == 3 && channels != 4) ? 255 :
                pixels[(i*channels + (channels == 1 ? 0 : c) + 1)*stride-1];
            CHECK(int(decoded.data[4*i+((c+1)%4)]) == expected);
        }
    }
    if (stride != 1) return;
    Buffer tga;
    write(TGA, w, h, channels, 1, 0, pixels, tga);
    CHECK(tga.size == 18 + pixels.size() && tga.data[16] == channels*8);
    CHECK(tga.data[18] == pixels[channels == 1 ? 0 : 2]);
    if (channels == 4) CHECK(tga.data[21] == pixels[3]);
    std::fill(pixels.begin(), pixels.begin()+w*channels*16, 18);
    std::fill(pixels.begin()+w*channels*16, pixels.end(), 235);
    for (int q : {1, 42, 75, 100}) {
        Buffer jpg, result;
        write(JPEG, w, h, channels, 1, q, pixels, jpg);
        CHECK(jpg.data[0] == 255 && jpg.data[1] == 216);
        CHECK(convert(p, jpg.bytes(), result));
        CHECK(p.detected == JPEG && p.channels == 3 && p.width == w && p.height == h);
        CHECK(std::abs(result.data[0]-18) < 30 && std::abs(result.data[result.size-1]-235) < 30);
    }
}

void exr(int channels, int option) {
    // Non-square, odd width, multiple PIZ blocks. HDR, fractional and negative
    // components are exactly representable in half and float.
    int w = 39, h = 35;
    std::vector<float> pixels(w*h*channels);
    for (size_t i = 0; i < pixels.size(); ++i) pixels[i] = (int(i % 113)-46) * 0.125f;
    if (option & 1) pixels[0] = 1.000001f;
    Buffer file, decoded;
    write(EXR, w, h, channels, 4, option,
        {reinterpret_cast<const uint8_t*>(pixels.data()), 4*pixels.size()}, file);
    CHECK(file.data[0] == 0x76 && file.data[3] == 1);
    Request p{};
    CHECK(convert(p, file.bytes(), decoded));
    CHECK(p.detected == EXR && p.channels == 4 && p.stride == 4 && p.width == w && p.height == h);
    auto f = reinterpret_cast<const float*>(decoded.data);
    for (int i = 0; i < w*h; ++i) for (int c = 0; c < 4; ++c) {
        const float wanted = c == 3 && channels < 4 ? 1 : pixels[i*channels + (channels == 1 ? 0 : c)];
        CHECK(f[i*4+c] == wanted);
    }
    Buffer shortRead;
    p = {};
    CHECK(!convert(p, file.bytes().first(18), shortRead));
}

void invalid() {
    for (int k : {0, 1, 2, 3, 4, 58}) for (int w : {-1, 0, 1, 8193, 1<<30}) {
        Request p{k, w, 4, 4, 1};
        uint8_t input[5]{};
        Buffer out;
        CHECK(!convert(p, input, out));
    }
    uint8_t bytes[64]{};
    Buffer file;
    write(PNG, 4, 4, 4, 1, 0, bytes, file);
    Request load{};
    file.data[20] ^= 0x40;
    Buffer out;
    CHECK(!convert(load, file.bytes(), out));
    CHECK(!out.size && load.width == 0);
}

// Check chunked output, chroma sampling, alpha stripping and the budget
// through the same memory callbacks that the shipped JPEG archive uses.
void jpegLimits() {
    constexpr int w = 157, h = 119;
    std::vector<uint8_t> pixels(w * h * 4);
    uint32_t seed = 41;
    for (auto& x : pixels) { seed = seed * 1664525u + 1013904223u; x = uint8_t(seed >> 24); }
    Buffer jpg;
    write(JPEG, w, h, 4, 1, 100, pixels, jpg);
    CHECK(usedScratch() == 0 && jpg.size > 8192);
    size_t i = 2;
    while (i + 11 < jpg.size && jpg.data[i] == 255 && jpg.data[i+1] != 0xc0)
        i += 2 + size_t(jpg.data[i+2]) * 256 + jpg.data[i+3];
    CHECK(i + 11 < jpg.size && jpg.data[i+1] == 0xc0 && jpg.data[i+9] == 3 && jpg.data[i+11] == 0x22);
    for (size_t j = 3; j < pixels.size(); j += 4) pixels[j] ^= 0xff;
    Buffer alt;
    write(JPEG, w, h, 4, 1, 100, pixels, alt);
    CHECK(jpg.size == alt.size && !std::memcmp(jpg.data, alt.data, jpg.size));

    for (size_t n : {i + 4, jpg.size / 2, jpg.size - 2, jpg.size - 1}) {
        Request r{};
        Buffer image;
        CHECK(!convert(r, jpg.bytes().first(n), image));
        CHECK(r.width == 0 && r.height == 0 && usedScratch() == 0);
    }
    for (size_t ceiling : {0, 2048, 8192}) {
        setScratchCeiling(ceiling);
        Request read{}, save{JPEG, w, h, 4, 1, 98};
        Buffer image, file;
        CHECK(!convert(read, jpg.bytes(), image) && usedScratch() == 0);
        CHECK(!convert(save, pixels, file) && usedScratch() == 0);
    }
    setScratchCeiling(Pixels * 4);
    Request read{};
    Buffer image;
    CHECK(convert(read, jpg.bytes(), image));
    CHECK(read.width == w && read.height == h && read.channels == 3 && usedScratch() == 0);
}

void limits() {
    for (const auto k : {PNG, JPEG, EXR}) {
        int stride = k == EXR ? 4 : 1;
        std::vector<uint8_t> pixels(37*51*stride*4);
        for (size_t i = 0; i < pixels.size(); ++i) pixels[i] = uint8_t(i % 29);
        Buffer file;
        write(k, 37, 51, 4, stride, 0, pixels, file);
        CHECK(usedScratch() == 0);
        for (size_t n : {size_t(2), size_t(6), size_t(9), size_t(17), size_t(34)}) {
            Request load{0,4,3,2,1,0,5,7}, before = load;
            Buffer shortRead;
            CHECK(!convert(load, file.bytes().first(n), shortRead));
            CHECK(!std::memcmp(&load, &before, sizeof(load)));
            CHECK(usedScratch() == 0);
        }
        Request load{};
        Buffer fresh;
        CHECK(convert(load, file.bytes(), fresh));
        CHECK(fresh.size && usedScratch() == 0);
    }
    Request p{PNG, 2048, 2048, 4, 1};
    CHECK(p.valid() && p.size() == Pixels);
    ++p.height;
    CHECK(!p.valid());
    Buffer bounded;
    CHECK(!bounded.resize(File+1) && !bounded.data && bounded.failed);
}

// Optional fixture transport for CPU-side comparisons with the same codec
// used by CoreJS. Input is one request followed by its payload on stdin.
int bridge() {
    Request plan{};
    Buffer input, out;
    if (std::fread(&plan, sizeof(plan), 1, stdin) != 1 || plan.count <= 0 ||
        !input.resize(size_t(plan.count)) || std::fread(input.data, 1, input.size, stdin) != input.size) return 2;
    if (!convert(plan, input.bytes(), out)) return 1;
    return std::fwrite(&plan, sizeof(plan), 1, stdout) == 1 &&
        std::fwrite(out.data, 1, out.size, stdout) == out.size ? 0 : 2;
}
}

int main(int argc, char** argv) {
    if (argc == 2 && std::strcmp(argv[1],"--bridge") == 0) return bridge();
    invalid();
    jpegLimits();
    limits();
    for (int format : {10, 12, 26, 27}) for (int quality : {0, 256}) {
        int n = format == 26 ? 1 : format == 27 ? 2 : 4;
        std::vector<uint8_t> solid(7 * 9 * n, 172);
        Buffer blocks;
        write(Blocks, 7, 9, n, 1, format + quality, solid, blocks);
        size_t bytes = format == 10 || format == 26 ? 8 : 16;
        CHECK(blocks.size == 6 * bytes);
        for (size_t i = 1; i < 6; ++i) CHECK(!std::memcmp(blocks.data, blocks.data + i*bytes, bytes));
    }
    for (int n : {1, 3, 4}) {
        roundTrip(n, 1);
        roundTrip(n, 2);
        for (int options : {0, 1, 2, 3, 4, 5, 8, 9}) exr(n, options);
    }
    CHECK(usedScratch() == 0);
    std::puts("Image conversion checks passed");
}
