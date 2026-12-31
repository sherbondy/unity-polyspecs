# Third-party notices

The [MIT license](LICENSE) covers the PolySpecs code and original samples. It does not license Unity, Lens Studio, SPECS OS, third-party tools, trademarks or upstream examples.

## Stream compression

Builds that use managed DEFLATE or gzip streams include the low-level routines from [pako 3.0.3](https://github.com/nodeca/pako/tree/d0101a9cf08e5260d962e47d1a095f530231e61d). The [build script](tools/compression-prepare.mjs) verifies and wraps the source for Lens Studio. The [MIT and zlib notices](Playground/Packages/com.polyspecs.bridge/Tools~/pako-LICENSE.txt) accompany the SDK and travel with those builds.

## 3D physics

The optional native physics module uses the CPU components of [NVIDIA PhysX 4.1.2](https://github.com/NVIDIAGameWorks/PhysX/tree/a2c0428acab643e60618c681b501e86f7fd558cc). The [BSD 3-Clause notice](Playground/Packages/com.polyspecs.bridge/Tools~/physx-LICENSE.txt) accompanies the binaries. The build script selects the constant-index NEON implementation for Clang and compiles the BVH34 mesh queries on ARM with [sse2neon 1.9.1](https://github.com/DLTcollab/sse2neon/tree/92f6de174717aef09033ad21568d5bb9e5470404). The package includes its [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/sse2neon-LICENSE.txt). The build also enables trigger pairs between trigger shapes, preserves the integrated articulation orientation and exposes drive impulses to the bridge. GPU and debugger support are disabled.

The bridge writes `Licenses.txt` alongside the Lens and includes the notice text in generated scripts as `polyNotices`. Include the notices in the materials that accompany a distributed build.

## Font rendering

The optional native text module uses [FreeType](https://github.com/freetype/freetype/tree/0a0221a1347e2f1e07c395263540026e9a0aa7c7). The [FreeType Project License](Playground/Packages/com.polyspecs.bridge/Tools~/freetype-LICENSE.txt) accompanies both binaries. The same module uses [HarfBuzz](https://github.com/harfbuzz/harfbuzz/tree/ed51d202cfd0c29372d3ee056eb0dc715688a410) for glyph shaping and [SheenBidi](https://github.com/Tehreer/SheenBidi/tree/ad1e91b4fc0f70480bd817931c05699837b1b7fb) for bidirectional text. It includes the [HarfBuzz notices](Playground/Packages/com.polyspecs.bridge/Tools~/harfbuzz-LICENSE.txt) and [SheenBidi license and notice](Playground/Packages/com.polyspecs.bridge/Tools~/sheenbidi-LICENSE.txt). Builds using this module include all three notices. Check the embedding and distribution terms for your font files separately.

This software is based in part on the work of the FreeType Team.
Portions of this software are copyright © 2026 The FreeType Project (www.freetype.org). All rights reserved.

[Noto Emoji](https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoemoji) is copyright © 2013 Google LLC. The bridge package includes the unmodified variable font under the [SIL Open Font License 1.1](Playground/Packages/com.polyspecs.bridge/Tools~/noto-emoji-LICENSE.txt). Builds that embed the fallback face include its notice. Keep it with distributed copies.

## Audio

The host encoder and optional streaming module use the Xiph.Org Foundation's [libogg 1.3.6](Playground/Packages/com.polyspecs.bridge/Tools~/libogg-LICENSE.txt) and [libvorbis 1.3.7](Playground/Packages/com.polyspecs.bridge/Tools~/libvorbis-LICENSE.txt). The bridge includes both BSD notices and adds them to Lenses that use the module. Keep these notices with distributed binaries. The [build script](Playground/Packages/com.polyspecs.bridge/Native~/build-audio.py) pins the source archives.

## Image conversion

This software is based in part on the work of the Independent JPEG Group. The optional image module uses [libjpeg-turbo](https://github.com/libjpeg-turbo/libjpeg-turbo/releases/tag/3.2.2), [stb_dxt](https://github.com/nothings/stb/tree/21866938dc8288aec83f31bb02e655a0d3847cd7), [LodePNG](https://github.com/lvandeve/lodepng/tree/95678a980e3f3d5633fa4a58a8d3e7b3854d64ee) and [TinyEXR](https://github.com/syoyo/tinyexr/tree/b9502408878645e830583a87380bd2a3851438f6). The [source manifest](Playground/Packages/com.polyspecs.bridge/Native~/image/sources.json) identifies the inputs by hash. Keep the [copyright and license notices](Playground/Packages/com.polyspecs.bridge/Tools~/images-LICENSE.txt) with the binaries. The exporter copies them into the build’s `Licenses.txt` when it includes this module.

## Cloth simulation

The optional native cloth module builds against the CPU solver and PxShared from [NvCloth](https://github.com/NVIDIAGameWorks/NvCloth/tree/6e86b1838ae185c527744d475d34777ff69c1b8a). The [NVIDIA Source Code License and notices](Playground/Packages/com.polyspecs.bridge/Tools~/nvcloth-LICENSE.txt) apply to those components. Keep the notice with redistributed binaries. PolySpecs includes it in exports that use the module. The PolySpecs bridge, host interface and tests are MIT licensed.

## Runtime navigation

The optional native navigation module builds against unmodified sources from [Recast Navigation v1.6.0](https://github.com/recastnavigation/recastnavigation/tree/6dc1667f580357e8a2154c28b7867bea7e8ad3a7). The [zlib license notice](Playground/Packages/com.polyspecs.bridge/Tools~/recast-LICENSE.txt) accompanies both binaries. Runtime bake builds include it in `Licenses.txt` and `polyNotices`. Projects that only use baked data omit the module.

## 2D physics

Standalone builds that use the Box2D backend include [@box2d/core](https://github.com/lusito/box2d.ts) and its [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/box2d-LICENSE.txt). The pinned port is version 0.11.0. Local changes apply contact force masks and axis locks, slider limits, continuous detection choices and per-world speed limits. The JavaScript bundle is generated by `node tools/bundle-physics.mjs` after `npm ci --ignore-scripts`.

Projects that use Unity 6.7’s Physics Core 2D include [Box2D 3](https://github.com/erincatto/box2d/tree/178495ba35695aefe9c321e569d2277f06db3b90) with PolySpecs contact filtering and joint changes under its [MIT license](Playground/Packages/com.polyspecs.bridge/Tools~/core2d-LICENSE.txt) and [Clipper2](https://github.com/AngusJohnson/Clipper2/tree/21ebba05db8894f0c7217ad35ea518080f324946) by Angus Johnson under the [Boost Software License](Playground/Packages/com.polyspecs.bridge/Tools~/core2d-clipper-LICENSE.txt). Both notices travel with those Lenses.

The optional Accelerated 2D backend includes [Box2D 2.4.1](https://github.com/erincatto/box2d/tree/9ebbbcd960ad424e03e5de6e66a40764c16f51bc) by Erin Catto. The package includes its [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/planar-LICENSE.txt). [build-planar.py](Playground/Packages/com.polyspecs.bridge/Native~/build-planar.py) pins the source and applies the local constraint and contact changes for the device, Simulator and test builds.

## Bundled developer dependencies

The bridge includes the following components in its local relay and development Lens. Their original notices are included in each bridge package.

- [ws](https://github.com/websockets/ws) · [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/ws-LICENSE.txt)
- [@noble/ciphers](https://github.com/paulmillr/noble-ciphers) · [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/noble-ciphers-LICENSE.txt)
- [@noble/hashes](https://github.com/paulmillr/noble-hashes) · [MIT notice](Playground/Packages/com.polyspecs.bridge/Tools~/noble-hashes-LICENSE.txt)

## AssetBundles and Hash128

The optional archive module uses [LZ4 1.10.0](https://github.com/lz4/lz4/tree/v1.10.0) under the [BSD 2-Clause license](Playground/Packages/com.polyspecs.bridge/Tools~/lz4-LICENSE.txt), Igor Pavlov’s public-domain [7-Zip 25.01 LZMA decoder](https://github.com/ip7z/7zip/blob/25.01/C/LzmaDec.c), and Bob Jenkins’s public-domain [SpookyHash V2](https://burtleburtle.net/bob/hash/spooky.html). The [build script](Playground/Packages/com.polyspecs.bridge/Native~/build-archive.py) verifies source checksums and selects aligned reads.

## Compute shader tools

The macOS editor helper links [SPIRV-Cross, Vulkan SDK 1.4.321.0](https://github.com/KhronosGroup/SPIRV-Cross/tree/vulkan-sdk-1.4.321.0) under the [MIT license](Playground/Packages/com.polyspecs.bridge/Tools~/spirv-cross-LICENSE.txt). The build uses the [DirectX Shader Compiler headers v1.8.2505.1](https://github.com/microsoft/DirectXShaderCompiler/tree/v1.8.2505.1) with their [license notices](Playground/Packages/com.polyspecs.bridge/Tools~/dxc-headers-LICENSE.txt). It loads the compiler library from the installed Unity editor. The package contains no copy of that library. [Build instructions and pinned source checksums](Playground/Packages/com.polyspecs.bridge/Native~/build-compute.py) are included.

## Authoring environments

Unity Editor, Unity packages, XRI, XR Hands and Unity-provided project defaults are subject to their applicable Unity terms. See [Unity package dependencies](Playground/Packages/manifest.json) and the license files in packages resolved by Unity Package Manager. Lens Studio, standard resource definitions, platform components and Specs NDK tooling are provided by Snap under its terms. Install the official SDKs separately. Editor and simulator captures illustrate use of these tools. Logos and product names belong to their respective owners.

The [source survey](Validation/projects.lock.json) and [behaviour pins](Validation/behaviours.lock.json) identify separate projects used for comparison. Each has its own terms. The bridge does not include copies of those projects. PolySpatial, PICO Spatial SDK and Snap’s Spectacles Interaction Kit are reference implementations for developer workflows and coordinate conventions. PolySpecs is an independent project.
