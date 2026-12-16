# Use C and C++ plugins

Keep your C# `DllImport` declarations. PolySpecs reads the calls reached by the Unity player, generates typed C entry points and builds one native module for the Lens. A managed package that uses those calls takes the same path as a game script.

## Prepare the project

1. Run the plugin in Unity first. Play Mode uses your normal [Unity plugin settings](https://docs.unity3d.com/6000.2/Documentation/Manual/PluginInspector.html) and the desktop build of your library.
2. Install [SPECS NDK](https://docs.lensstudio.com/develop/specs-ndk/overview) and CMake 3.20 or later. The exporter looks for `SpecsNDK-Toolchain-Clang.cmake` under `~/SpecsNDK/ndk`. To use another location, launch Unity with `SPECS_NDK` set to that directory. Set `POLYSPECS_CMAKE` to the CMake executable if needed.
3. Put portable `.c`, `.cpp`, `.cc` or `.cxx` files in a folder such as `Assets/Plugins/terrainmath/`. The folder name or source basename should match the import library. A registered package can supply a `Plugins` folder too.
4. Open **Tools / PolySpecs / Build and Preview**. Choose **Standalone game** and enable **Include native module**. Leave **Native source folders** blank for automatic discovery. To select several source trees, enter project-relative paths separated by semicolons.
5. Build the SPK. Check `nativeImports`, `pluginSha256`, `nativeBytes` and `packageBytes` in `report.json`. Open the generated project in Lens Studio and run your game in the Simulator. Check again on the glasses before distribution.

The [command line exporter](Build.md#automate-an-export) accepts `-polyNative true` and `-polyNativePluginRoots "Assets/Plugins/terrainmath;Packages/com.example.geometry/Runtime/Native"`. Include only code you trust. The exporter compiles all eligible translation units in explicit roots. It does not run a plugin's own build scripts.

## Follow a call

For a small example, save this as `Assets/Plugins/terrainmath/terrainmath.c`.

```c
#include <stdint.h>

void raise_heights(float *heights, int32_t count, float delta) {
    for (int32_t i = 0; i < count; ++i)
        heights[i] += delta;
}
```

For Unity Play Mode on an Apple Silicon Mac, run this from your project root before importing the plugin. Skip this step for a library that already provides a compatible desktop build.

```sh
mkdir -p Assets/Plugins/OSX
clang -dynamiclib -O2 Assets/Plugins/terrainmath/terrainmath.c \
    -o Assets/Plugins/OSX/libterrainmath.dylib
```

Attach **Heights.cs** to a GameObject. The second height should be 2.5 in both Unity and the Lens.

```csharp
using System.Runtime.InteropServices;
using UnityEngine;

public sealed class Heights : MonoBehaviour
{
    [DllImport("terrainmath", CallingConvention = CallingConvention.Cdecl)]
    static extern void raise_heights(
        [In, Out, MarshalAs(UnmanagedType.LPArray, SizeParamIndex = 1)]
        float[] heights, int count, float delta);

    void Start()
    {
        var heights = new[] { 1f, 2f, 3f };
        raise_heights(heights, heights.Length, 0.5f);
        Debug.Log(heights[1]);
    }
}
```

C++ libraries must expose a C ABI, typically with `extern "C"`. A desktop DLL or dylib alone cannot run on SPECS. If you build static libraries yourself, use the matching NDK toolchains for `Plugins/SPECS/Device/libterrainmath.a` and `Plugins/SPECS/Simulator/libterrainmath.a`. Keep a single definition of each symbol. With `__Internal`, narrow the source folders to avoid linking unrelated plugins.

## Choose a memory contract

| C# declaration | What crosses the boundary |
| --- | --- |
| Numbers, enums and sequential structs | The target compiler uses the declared layout. Generated size and field-offset checks run for both targets. Specify one-byte booleans with `MarshalAs(UnmanagedType.U1)` when needed. |
| `ref`, `out` and one-dimensional arrays | Shared argument storage preserves overlapping ranges. Declare the size parameter where available. Keep access within the passed allocation. |
| `string` and `StringBuilder` | Use UTF-8 or UTF-16 and a bounded output capacity. String results require separately allocated, null-terminated storage compatible with `free`. |
| `IntPtr` | A plugin can return a handle and accept it in subsequent calls. Use the plugin's own release function. Marshal reads and writes require an allocation or pinned buffer the runtime owns. |
| `UIntPtr` | An unsigned 64-bit integer, suitable for `size_t`. |
| Delegates | Synchronous calls on the script thread, including reentrant calls. Use a `GCHandle` for managed context and release it in `finally`. Never retain the callback or call it on a worker thread. |

A single native call frame and the Marshal allocation pool each have a 16 MiB ceiling. Native code remains responsible for validating lengths and freeing resources. Pointer arguments into game data are temporary. Do not store them for another call. See [structure marshalling](https://learn.microsoft.com/en-us/dotnet/standard/native-interop/customize-struct-marshalling) for fixed fields and packing.

Use [collection views](Compute.md#share-a-buffer) to work with the same data in C#. Pinned arrays, `fixed`, `stackalloc`, `NativeArray` views and byte offsets refer to bounded storage. Dynamic symbol lookup, overlapping fields in interop structs, arbitrary process addresses, weak GC handles and background callbacks are outside this path. The Lens does not load a Unity player, a Burst binary or a desktop native plugin.

## Check a build

- **PS210** identifies an unsupported signature. Check the method, calling convention, layout and parameter types.
- **PS351** identifies missing native inputs or a disabled native module. Check plugin roots and the NDK directory.
- **PS352** identifies a compiler or linker error. Check the first error, the selected sources and the target architecture.

Inspect `Licenses.txt` beside the SPK. The exporter includes conventional UTF-8 LICENSE, NOTICE and COPYING files next to selected units and in explicit source folders. Check for any additional notices required by your dependencies.

The [native comparison](https://polyspecs.dev/reports/imports.json) runs the same [C# client](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/ImportTrial.cs) against C, C++ and [xxHash 0.8.3](https://github.com/Cyan4973/xxHash/tree/e626a72bc2321cd320e953a0ccf1584cad60f363). The [pointer comparison](https://polyspecs.dev/reports/ranges.json) includes interior references, native slices and callbacks alongside Addressables. These comparisons run in Unity Play Mode and Lens Studio Simulator. The reports also identify the compiled ARM64 binaries. They do not measure execution on glasses.
