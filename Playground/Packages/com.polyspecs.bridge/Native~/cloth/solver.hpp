#pragma once
#include <cstdint>
#include <memory>
#include <span>

namespace ps::cloth {
// One independent scene per returned function. Host and Lens use the same ABI.
class World final {
    struct State;
    std::unique_ptr<State> state;
public:
    World();
    ~World();
    World(const World&)=delete;
    World& operator=(const World&)=delete;
    // Returns the number of output floats or a negative status. All input
    // fields are packed float32, including exact integer counts and handles.
    int execute(std::span<const std::uint8_t> source,std::span<std::uint8_t> target);
};
}
