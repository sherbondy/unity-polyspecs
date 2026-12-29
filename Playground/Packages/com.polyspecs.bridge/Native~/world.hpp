#pragma once
#include <cstdint>
#include <memory>
#include <span>

namespace ps {
// Synchronous dynamic extent of command 20. The native dispatcher never
// calls the script runtime from a worker thread.
struct ContactSink {
    void* context;
    int (*invoke)(void*,std::span<std::uint8_t>) noexcept;
};
// One independently disposable world per running Lens scene. All commands
// use bounded, little-endian float32 messages. JS never receives a pointer.
class World {
    struct State;
    std::unique_ptr<State> state;
    bool active=false;
public:
    World();
    ~World();
    int execute(std::span<const std::uint8_t> data, std::span<std::uint8_t> result,
                const ContactSink* sink=nullptr) noexcept;
};
}
