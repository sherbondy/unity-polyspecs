#pragma once

#include <memory>
#include <cstdint>
#include <span>

namespace ps::core2d {
// Only valid during a synchronous Step. The solver uses a single worker
// on this thread. A callback never retains an ArrayBuffer or VM object.
struct ContactSink {
    void* context;
    int (*invoke)(void*,std::span<uint8_t>) noexcept;
};
class World final {
public:
    World();
    ~World();
    World(const World&)=delete;
    World& operator=(const World&)=delete;
    int execute(std::span<const std::uint8_t> in, std::span<std::uint8_t> out,ContactSink* sink=nullptr);
private:
    struct Impl;
    std::unique_ptr<Impl> impl;
};
}
