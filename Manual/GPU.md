# Compute shaders and readback

Use Unity [ComputeShader](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ComputeShader.html) assets to calculate game data. PolySpecs compiles the HLSL for Metal in the macOS Simulator and Vulkan on SPECS. The native module runs kernels on an offscreen queue. Check availability before dispatch and measure the cost on your target device.

## Test a buffer

In an empty Unity scene, create `Score.compute`. Nine entries and eight threads per group exercise the boundary at the end of the buffer. Each thread writes one four-float record.

```hlsl
#pragma kernel Score
RWStructuredBuffer<float4> _Results;
int _Count;

[numthreads(8, 1, 1)]
void Score(uint3 id : SV_DispatchThreadID)
{
    if (id.x >= _Count) return;
    _Results[id.x] = float4(2.0 * id.x, id.x + 3, 0, 1);
}
```

Create `BufferScore.cs`. The stride is 16 bytes, the size of one `float4`. Keep the buffer alive until the readback completes. Consume the returned view in the same frame.

```csharp
using UnityEngine;
using UnityEngine.Rendering;

public sealed class BufferScore : MonoBehaviour
{
    public ComputeShader program;
    public float total;

    async void Start()
    {
        if (!SystemInfo.supportsComputeShaders || !SystemInfo.supportsAsyncGPUReadback)
        {
            Debug.Log("GPU path unavailable");
            return;
        }

        const int count = 9;
        int index = program.FindKernel("Score");
        using (var buffer = new ComputeBuffer(count, 16))
        {
            program.SetInt("_Count", count);
            program.SetBuffer(index, "_Results", buffer);
            program.Dispatch(index, (count + 7) / 8, 1, 1);

            var request = await AsyncGPUReadback.RequestAsync(buffer);
            if (request.hasError)
            {
                Debug.LogError("Readback failed");
                return;
            }
            var values = request.GetData<Vector4>();
            for (int i = 0; i < count; ++i)
                total += values[i].x;
            Debug.Log("GPU total " + total);
        }
    }
}
```

1. Add **Buffer Score** to an active object. Assign `Score.compute` to **Program** and leave **Total** at zero.
2. Enter Play Mode with Metal enabled. Look for **GPU total 72**. If the availability check fails, use a machine with graphics enabled.
3. Exit Play Mode. Open **Tools / PolySpecs / Build and Preview**, choose **Standalone game** and enable **Include native module**. Build the SPK from the macOS Editor. The compiler uses Unity’s DXC library.
4. Open the export in Lens Studio. Check the same total in the Simulator. [Run on glasses](Device.md) and record the total, dispatch time and peak memory. The hardware path needs separate validation.

## Prepare a kernel

- Use `#pragma kernel` entries with static thread group sizes. Check `GetKernelThreadGroupSizes` when sharing host code across kernels. Bind buffers and textures for each kernel index. Use matching structured strides and explicit padding.
- Place include files in the project or a resolved package. Up to 64 keyword combinations per kernel are compiled for both backends. Check the `compute/` entries in the asset breakdown before adding variants.
- Use `Dispatch` or a valid indirect arguments buffer. A command buffer can bind data, update counters and submit work in recorded order. Keep work groups small and bound every potentially out-of-range load or store.
- Writable images require a compatible render texture with `enableRandomWrite` set before creation. Match texture type, mip, format and dimensions. Check [render target budgets](Cameras.md#budget-a-render-target) for cameras. The compute queue has no direct access to the headset compositor or private Unity handles.

### Compare keyword variants

Test a shader with both local and global flags. Disable the global flag, switch one local flag and dispatch. Next, enable a global flag with the same name and dispatch again. A local-only declaration should keep its own value. Check the output buffer after each dispatch, as well as the keyword state.

[Swatch](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Runtime/SwatchTrial.cs) builds a small compute kernel and [compares nine dispatches](../Validation/simulator/swatch.json) across keyword and buffer changes. This recording tests the desktop Simulator. Compare the kernel on physical SPECS before relying on its timing or precision.

## Record a compute pass

In a URP renderer feature, call `AddComputePass` from `RecordRenderGraph`. Pass handles through the pass data and resolve them inside the render function. Use the command buffer on `ComputeGraphContext` to bind parameters and dispatch the kernel.

| Where the data lives | How to bind it |
| --- | --- |
| A persistent `GraphicsBuffer` | Call `ImportBuffer` for the camera graph. Keep the underlying buffer alive through its final readback and dispose it yourself. |
| Several passes in one camera | Use `CreateBuffer` with a positive count and stride. Declare each consumer with `UseBuffer`. Mark a producer with `AccessFlags.Write` and a later reader with `AccessFlags.Read`. |
| One pass | Use `CreateTransientBuffer` on its builder. It is already available in this pass. Keep it private and let the graph release it. |

Check [Tessera](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Tessera/Runtime/TesseraTrial.cs) for the readback check and [Furnace](https://github.com/sherbondy/unity-polyspecs/blob/main/Validation/Players/Furnace/Runtime/FurnaceTrial.cs) for a texture result. Preview a small buffer first. Check the first and last values before relying on the whole result in a game.

Allow up to 128 buffer handles per camera graph. Handles expire with the graph. The Lens submits work in recorded order even if the builder requests async compute. Budget for dispatch and readback on the same timeline as your [camera passes](RendererFeatures.md#check-attachments).

### Inspect a compute heatmap

Change the texture size to compare the Unity and Lens readbacks from the URP compute sample. Each square shows one grayscale sample. The yellow outlines mark differences. The numbers below give the pixel coordinates followed by the Unity and Lens values. All four channels carry the same byte, so a change in one square counts as four channel differences.

The [signed comparison](../Validation/observations/furnace.json) checks 384 pixels across four sizes, plus the time and dimensions. Each differing channel is off by one level out of 255. This case remains outside the exact-match set. For game logic that compares a value with a hard threshold, test values on both sides of the boundary.

## Keep a readback valid

[AsyncGPUReadback](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rendering.AsyncGPUReadback.html) accepts buffers, texture regions and layers. Use callbacks, an await or command buffer requests. Check `done` and `hasError` before [GetData](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Rendering.AsyncGPUReadbackRequest.GetData.html). Readback offsets and lengths for buffers are **bytes**, while texture regions are in pixels and layers.

The Lens stages a snapshot at submission and usually signals completion on the next tick. A request-owned view expires after its completion frame. Copy results you want to keep. For `RequestIntoNativeArray` or `RequestIntoNativeSlice`, allocate enough space for the complete result. Wait for completion before reusing or disposing the destination. Avoid overlapping writers. Compressed and integer data have stricter format rules.

## Diagnose cost and failures

| Symptom | What to check |
| --- | --- |
| [PS346](https://polyspecs.dev/diagnostics/#PS346) | Native modules, the shader source, includes, keyword count and compiler diagnostics. |
| [PS347](https://polyspecs.dev/diagnostics/#PS347) | Kernel dispatch and data transfer can stall the current frame. The Lens waits for native work before returning. Budget 16 MiB per dispatch and a separate 16 MiB for pending readback data. |
| [PS348](https://polyspecs.dev/diagnostics/#PS348) | Check the volume’s format, dimensions, mip data and Read/Write setting. For imported arrays and volumes use RGBA32, RGBAHalf or RGBAFloat. |
| Simulator works but SPECS does not | Check `SystemInfo.supportsComputeShaders`, kernel availability, shader branches, work group limits and target formats. Metal results cannot establish Vulkan device support. |

The [guide test](../Validation/simulator/guideexamples.json) uses the source blocks on this page. The [kernel test](../Validation/simulator/kernel.json) exercises buffer transforms, indirect arguments, keywords, counters and images. The [upload test](../Validation/simulator/uploads.json) checks offsets and source data. The [readback test](../Validation/simulator/readback.json) exercises the public request overloads, including command buffers, array and slice destinations and views of packed data. Reaching every overload in the test leaves format, lifetime and hardware combinations to check in your own game.
