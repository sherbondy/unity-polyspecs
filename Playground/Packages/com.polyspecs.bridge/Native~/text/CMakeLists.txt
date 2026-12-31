cmake_minimum_required(VERSION 3.20)
project(PolySpecsText LANGUAGES C CXX)
set(POLYSPECS_FREETYPE_ROOT "" CACHE PATH "Pinned FreeType checkout from build-text.py")
set(ft "${POLYSPECS_FREETYPE_ROOT}")
# Memory faces only. Compile the scalable SFNT drivers, hinting and glyph
# rasterizers. No platform font service, file loader or compression library.
add_library(text_core STATIC face.cpp)
foreach(unit base/ftbase base/ftinit base/ftsystem base/ftdebug base/ftbbox base/ftmm base/ftglyph
             base/ftbitmap base/ftgasp base/ftsynth base/fttype1 base/ftcid base/ftfstype base/ftstroke
             autofit/autofit sfnt/sfnt truetype/truetype cff/cff psnames/psnames psaux/psaux
             pshinter/pshinter raster/raster smooth/smooth sdf/sdf)
    target_sources(text_core PRIVATE "${ft}/src/${unit}.c")
endforeach()
target_include_directories(text_core PRIVATE "${ft}/include" "${CMAKE_CURRENT_SOURCE_DIR}")
target_compile_features(text_core PUBLIC cxx_std_20)
target_compile_definitions(text_core PRIVATE FT2_BUILD_LIBRARY
    FT_CONFIG_OPTIONS_H="options.h" FT_CONFIG_MODULES_H="modules.h")
set_target_properties(text_core PROPERTIES POSITION_INDEPENDENT_CODE ON)
target_compile_options(text_core PRIVATE -Oz -fvisibility=hidden -ffunction-sections -fdata-sections
    "-ffile-prefix-map=${CMAKE_SOURCE_DIR}=PolySpecs" "-ffile-prefix-map=${ft}=FreeType")
set(POLYSPECS_BIDI_ROOT "" CACHE PATH "Pinned SheenBidi checkout from build-text.py")
set(sb "${POLYSPECS_BIDI_ROOT}")
add_library(text_bidi STATIC "${sb}/Source/SheenBidi.c")
set_target_properties(text_bidi PROPERTIES POSITION_INDEPENDENT_CODE ON)
target_include_directories(text_bidi PRIVATE "${sb}/Headers" "${sb}/Source")
target_compile_definitions(text_bidi PRIVATE SB_CONFIG_UNITY)
target_compile_options(text_bidi PRIVATE -Oz -fvisibility=hidden -ffunction-sections -fdata-sections
    "-ffile-prefix-map=${sb}=SheenBidi")
target_include_directories(text_core PRIVATE "${sb}/Headers")
target_link_libraries(text_core PRIVATE text_bidi)
# Compile the shapers and Unicode data with no file or system font access.
set(POLYSPECS_HARFBUZZ_ROOT "" CACHE PATH "Pinned HarfBuzz checkout from build-text.py")
set(hb "${POLYSPECS_HARFBUZZ_ROOT}/src")
add_library(text_shape STATIC "${hb}/harfbuzz.cc")
target_compile_features(text_shape PRIVATE cxx_std_20)
target_compile_definitions(text_shape PRIVATE
    HB_NO_OPEN HB_NO_MMAP HB_NO_GETENV HB_NO_ATEXIT HB_NO_SETLOCALE HB_NO_BUFFER_SERIALIZE
    HB_NO_BUFFER_VERIFY HB_NO_BUFFER_MESSAGE HB_NO_OT_FONT_GLYPH_NAMES HB_NO_META
    HB_NO_DRAW HB_NO_SVG HB_NO_MATH HB_NO_STYLE
    HB_OPTIMIZE_SIZE_MORE HB_MINIMIZE_MEMORY_USAGE)
set_target_properties(text_shape PROPERTIES POSITION_INDEPENDENT_CODE ON)
target_compile_options(text_shape PRIVATE -Oz -fno-exceptions -fno-rtti -fvisibility=hidden
    -fvisibility-inlines-hidden -ffunction-sections -fdata-sections "-ffile-prefix-map=${hb}=HarfBuzz")
target_include_directories(text_core PRIVATE "${hb}")
target_link_libraries(text_core PRIVATE text_shape)
if(SPECSNDK OR DEFINED CMAKE_TOOLCHAIN_FILE)
    add_library(polyspecstext SHARED binding.cpp)
    target_link_libraries(polyspecstext PRIVATE text_core)
    target_compile_options(polyspecstext PRIVATE -Oz -fvisibility=hidden -ffunction-sections -fdata-sections)
    if(APPLE)
        target_link_options(polyspecstext PRIVATE -Wl,-dead_strip -Wl,-x -Wl,-exported_symbol,_CoreJsOnLoad -Wl,-exported_symbol,_CoreJsOnUnload)
    else()
        target_link_options(polyspecstext PRIVATE -Wl,--gc-sections -Wl,--strip-all -Wl,--exclude-libs,ALL)
    endif()
else()
    enable_testing()
    add_executable(font_test tests.cpp)
    target_link_libraries(font_test PRIVATE text_core)
    add_test(NAME PolySpecsText COMMAND font_test)
    # This fixture stays in the pinned tooling checkout, outside the Lens.
    set(color_fixture "${POLYSPECS_HARFBUZZ_ROOT}/test/subset/data/expected/colr/TwemojiMozilla.subset.default.3297.ttf")
    if(EXISTS "${color_fixture}")
        add_test(NAME PolySpecsTextColor COMMAND font_test --color "${color_fixture}")
    endif()
    if(POLYSPECS_NODE_INCLUDE)
        add_library(text_driver MODULE node.cpp)
        set_target_properties(text_driver PROPERTIES PREFIX "" SUFFIX ".node")
        target_include_directories(text_driver PRIVATE "${POLYSPECS_NODE_INCLUDE}")
        target_link_libraries(text_driver PRIVATE text_core)
        if(APPLE)
            target_link_options(text_driver PRIVATE -Wl,-undefined,dynamic_lookup)
        endif()
    endif()
endif()
