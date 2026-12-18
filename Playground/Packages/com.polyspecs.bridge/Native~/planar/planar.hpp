#pragma once

#include <memory>
#include <cstdint>
#include <span>

namespace ps::planar {
class World final {
public:
    World();
    ~World();
    World(const World&)=delete;
    World& operator=(const World&)=delete;
    int execute(std::span<const std::uint8_t> in, std::span<std::uint8_t> out);
private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
}
