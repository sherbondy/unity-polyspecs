#pragma once
#include <cstdint>
#include <memory>
#include <span>

namespace ps {
// One independently disposable world per running Lens scene. All commands
// use bounded, little-endian float32 messages. JS never receives a pointer.
class World {
    struct State;
    std::unique_ptr<State> state;
public:
    World();
    ~World();
    int execute(std::span<const std::uint8_t> data, std::span<std::uint8_t> result) noexcept;
};
}
