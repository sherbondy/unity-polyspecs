cmake_minimum_required(VERSION 3.20)
project(PolySpecsPlugins LANGUAGES C CXX)
if(NOT DEFINED POLYSPECS_INPUT OR NOT DEFINED CMAKE_TOOLCHAIN_FILE)
    message(FATAL_ERROR "Build from the PolySpecs exporter with the SPECS NDK.")
endif()

# Input lists are data. Project-owned build scripts, tools and CMake
# expressions are never included or executed by this target.
file(STRINGS "${POLYSPECS_INPUT}/sources.txt" units ENCODING UTF-8)
file(STRINGS "${POLYSPECS_INPUT}/include.txt" dirs ENCODING UTF-8)
add_library(polyspecsplugins SHARED binding.cpp ${units})
set_source_files_properties(binding.cpp PROPERTIES INCLUDE_DIRECTORIES "${CMAKE_CURRENT_SOURCE_DIR};${POLYSPECS_INPUT}")
# Keep plugin includes scoped to plugin units. In particular, a project
# file named 'span' must not change how the bridge sees system headers.
if(units)
    set_source_files_properties(${units} PROPERTIES INCLUDE_DIRECTORIES "${dirs}")
endif()
target_compile_features(polyspecsplugins PRIVATE c_std_17 cxx_std_20)
target_compile_options(polyspecsplugins PRIVATE -Oz -ffunction-sections -fdata-sections
    -fvisibility=hidden "-ffile-prefix-map=${CMAKE_SOURCE_DIR}=PolySpecs"
    "-ffile-prefix-map=${POLYSPECS_INPUT}=Generated")
foreach(dir IN LISTS dirs)
    target_compile_options(polyspecsplugins PRIVATE "-ffile-prefix-map=${dir}=Plugin")
endforeach()
if(APPLE)
    file(STRINGS "${POLYSPECS_INPUT}/simulator.txt" archives ENCODING UTF-8)
    target_link_options(polyspecsplugins PRIVATE -Wl,-dead_strip -Wl,-x
        -Wl,-exported_symbol,_CoreJsOnLoad -Wl,-exported_symbol,_CoreJsOnUnload)
else()
    file(STRINGS "${POLYSPECS_INPUT}/device.txt" archives ENCODING UTF-8)
    target_link_options(polyspecsplugins PRIVATE -Wl,--gc-sections -Wl,--strip-all -Wl,--exclude-libs,ALL -Wl,-z,defs)
endif()
target_link_libraries(polyspecsplugins PRIVATE ${archives})
