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
  PhysXCooking PhysXExtensions SceneQuery SimulationController FastXml PhysXPvdSDK PhysXTask PhysXVehicle PhysXCharacterKinematic)
foreach(component IN LISTS sdk_components)
  include("${PHYSX_ROOT_DIR}/${PROJECT_CMAKE_FILES_DIR}/${component}.cmake")
  target_compile_options(${component} PRIVATE -fno-rtti -fno-exceptions)
endforeach()

# Both variants reuse the CPU SDK build. Only vehicle scenes pay for
# suspension code, wheel constraints, queries and tire shaders in the Lens.
foreach(variant ps_world ps_vehicles)
  add_library(${variant} STATIC ../world.cpp)
  target_compile_features(${variant} PRIVATE cxx_std_20)
  if(variant STREQUAL ps_vehicles)
    target_compile_definitions(ps_vehicles PUBLIC POLYSPECS_VEHICLES)
    target_link_libraries(ps_vehicles PUBLIC PhysXVehicle)
  endif()
  target_link_libraries(${variant} PUBLIC PhysXCharacterKinematic PhysXExtensions PhysXCooking PhysX PhysXCommon)
endforeach()
