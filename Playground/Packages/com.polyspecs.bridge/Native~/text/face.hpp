#pragma once
#include <cstdint>
#include <memory>
#include <span>

namespace ps::text {
// One instance per scene. The font bytes outlive the FT_Face and are never
// borrowed from a JavaScript heap across calls.
class Face {
    class State;
    std::unique_ptr<State> state;
public:
    Face();
    ~Face();
    int execute(std::span<const std::uint8_t> in,std::span<std::uint8_t> out);
};
}
