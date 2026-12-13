# Build only the CPU subset. Use PhysX's own file lists, applied to a
# revision-checked sparse source tree outside the distributed UPM package.
set(PHYSX_ROOT_DIR "${POLYSPECS_PHYSX_ROOT}/physx")
set(PXSHARED_PATH "${POLYSPECS_PHYSX_ROOT}/pxshared")
set(PROJECT_CMAKE_FILES_DIR source/compiler/cmake)
if(APPLE)
  set(TARGET_BUILD_PLATFORM mac)
else()
  set(TARGET_BUILD_PLATFORM linux)
endif()
set(PX_GENERATE_STATIC_LIBRARIES ON)
set(CMAKE_CXX_STANDARD 14)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(CMAKE_CXX_VISIBILITY_PRESET hidden)
set(CMAKE_VISIBILITY_INLINES_HIDDEN YES)
add_compile_definitions(NDEBUG PX_PHYSX_STATIC_LIB DISABLE_CUDA_PHYSX PX_SUPPORT_PVD=0 PX_NVTX=0)
add_compile_options(-ffunction-sections -fdata-sections -fno-strict-aliasing -ffp-contract=off
    "-ffile-prefix-map=${POLYSPECS_PHYSX_ROOT}=PhysX"
    "-ffile-prefix-map=${CMAKE_SOURCE_DIR}=PolySpecs"
    "-ffile-prefix-map=${CMAKE_BINARY_DIR}=Build")
if(CMAKE_CXX_COMPILER_ID MATCHES "Clang")
  add_compile_options(-Oz -Wno-invalid-offsetof -Wno-deprecated-declarations)
else()
  add_compile_options(-Os)
endif()
include_directories("${PXSHARED_PATH}/include" "${PHYSX_ROOT_DIR}/include")
set(sdk_components PhysXFoundation LowLevel LowLevelAABB LowLevelDynamics PhysX PhysXCommon
  PhysXCooking PhysXExtensions SceneQuery SimulationController FastXml PhysXPvdSDK PhysXTask)
foreach(component IN LISTS sdk_components)
  include("${PHYSX_ROOT_DIR}/${PROJECT_CMAKE_FILES_DIR}/${component}.cmake")
  target_compile_options(${component} PRIVATE -fno-rtti -fno-exceptions)
endforeach()

add_library(ps_world STATIC ../world.cpp)
target_compile_features(ps_world PRIVATE cxx_std_20)
target_link_libraries(ps_world PUBLIC PhysXExtensions PhysXCooking PhysX PhysXCommon)
