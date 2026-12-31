# Runtime sprites and textures

Turn an image into a sprite, pack several images into one texture, or change a sprite’s geometry while it is visible. Start with a small image and a **Simple** SpriteRenderer in a [2D game](Panels.md).

## Compare sprite colors

Sprite Press draws two sprites from one texture. The left sprite bends with a blend shape. The right starts as a triangle, then switches to four vertices with new texture coordinates and vertex colors.

![Sprite Press in Unity Play Mode at frame 15. The left rectangle bends and the right sprite is a triangle.](../docs/public/images/sprite-15.png)

Each frame has 22 measurement points. In the interactive manual, choose a frame and select a point in the Unity capture. **Largest gap** jumps to the point with the largest difference for that frame. The RGB readings come from the camera outputs at 1024 × 768.

| Blend | Points within 2 levels per channel | Peak difference | Mean fps during motion | Frame p95 |
| --- | --- | --- | --- | --- |
| [Default](../Validation/simulator/sprite-default.json) | 129 / 132 | 21 / 255 | 30.01 | 35.63 ms |
| [Linear transparency](../Validation/simulator/sprite-layers.json) | 132 / 132 | 1 / 255 | 29.99 | 35.78 ms |

For translucent edges in a Linear project, try **Build and Preview / Advanced settings / Linear transparency**. At frame 15 the brightest channel of point 13 reads 208 in Unity and 187 with default blending. The [extra background sample](Rendering.md#blend-transparent-layers) improves this edge. Profile overlapping layers on your device.

The signed Simulator runs matched all 69 measured values and passed 44 C# checks. The last 240 updates measure animation after the camera readbacks. Across all 360 updates the runs averaged 29.70 and 29.68 fps respectively. Frame times exceeded 33.33 ms in 109 of 240 frames with default blending and 83 of 240 frames with linear transparency. These figures describe this scene in the Simulator.

## Make a sprite from an image

1. Save a small PNG or JPEG under `Assets` with a `.bytes` extension. Drag the resulting TextAsset to **Source** on the script below.
2. Add a SpriteRenderer to an object in front of the camera. Leave its draw mode at **Simple**. Attach `PictureBadge.cs` to the same object.
3. Press Play, then [build a standalone Lens](Build.md). Enable **Include native module**. The image codec ships with the package and is included automatically for calls that need it. A build with native code disabled reports `PS466`.

```csharp
using UnityEngine;

[RequireComponent(typeof(SpriteRenderer))]
public class PictureBadge : MonoBehaviour
{
    public TextAsset source;
    Texture2D image;
    Sprite badge;

    void Start()
    {
        image = new Texture2D(2, 2, TextureFormat.RGBA32, false);
        if (!image.LoadImage(source.bytes, false))
        {
            Debug.LogError("Could not read the badge image.");
            return;
        }
        var rect = new Rect(0, 0, image.width, image.height);
        badge = Sprite.Create(image, rect, new Vector2(.5f, .5f),
            image.height, 0, SpriteMeshType.FullRect);
        GetComponent<SpriteRenderer>().sprite = badge;
    }

    void OnDestroy()
    {
        if (badge) Destroy(badge);
        if (image) Destroy(image);
    }
}
```

[Sprite.Create](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Sprite.Create.html) takes a rectangle in pixels from the lower left. The pivot is a fraction of that rectangle. Setting pixels per unit to the image height makes the sprite one unit tall. [ImageConversion](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/ImageConversion.html) handles the file data. `LoadImage` uploads the result. Check its return value before using the new dimensions. A failed decode can replace the previous image.

### Choose a file format

| Task | API | Check |
| --- | --- | --- |
| Load a photo or icon | `LoadImage` | JPEG or PNG bytes, including a slice of a larger packet with `ReadOnlySpan<byte>` |
| Read high dynamic range data | `LoadImage` | Single-part EXR with 1, 3 or 4 channels, full sampling and a supported compression mode |
| Save a texture | `EncodeToPNG`, `EncodeToJPG`, `EncodeToTGA`, `EncodeToEXR` | Readable CPU pixels. JPEG drops alpha. TGA is an output format here |
| Save a buffer | `EncodeArrayTo…` or `EncodeNativeArrayTo…` | Uncompressed GraphicsFormat, width, height and row pitch in bytes. Dispose the returned native array |

Keep each edge at or below 4,096 pixels. An encoded file can use up to 20 MiB. A decoded texture, including requested mip levels, has a 16 MiB limit. An RGBA32 image at 2,048 × 2,048 already uses all 16 MiB before mipmaps. The [signed Lens size](Build.md) and runtime memory have separate limits. Encoding a texture during play does not shrink the original assets in a build.

For a thumbnail, use `EncodeToJPG(85)` and check the returned length before sending it. The encoder drops alpha and uses 4∶2∶0 color sampling even at quality 100. A red edge can tint neighboring pixels. Use PNG for sharp UI graphics, alpha masks or precise pixel comparisons. Check the return value of `LoadImage` before using the decoded texture. A truncated JPEG or a decode that exceeds the scratch memory budget fails.

`Texture2D.Compress` works on readable textures with base dimensions divisible by four. It can produce BC1, BC3, BC4 or BC5 depending on the source channels. Check `texture.format` afterward. Hardware uploads, block encoders and color profiles can vary across targets. For a remote file, check [request permissions](Requests.md) and keep a fallback image.

## Pack an atlas

Use `GenerateAtlas` for rectangle placement alone. Use [PackTextures](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/Texture2D.PackTextures.html) to allocate the texture and copy the pixels. Make the inputs readable and keep them alive during packing. The returned rectangles are normalized, in input order.

In a MonoBehaviour, declare `public Texture2D front, back;` and `public SpriteRenderer face;`. Attach the script to a GameObject and assign a SpriteRenderer to **Face**.

Import two PNG files. Enable **Read/Write** on both textures. Set **Non-Power of 2** to **None** to keep the aspect ratio of a 4∶3 image. With **Max Size** set to 256, a 1024 × 768 PNG imports at 256 × 192. For an uncompressed single level, disable mipmaps and choose **Compression / None**. Click **Apply**, then drag the textures to **Front** and **Back** in the Inspector. Use this code in `Start`.

```csharp
var atlas = new Texture2D(2, 2, TextureFormat.RGBA32, false);
var regions = atlas.PackTextures(new[] { front, back }, 2, 1024, false);
if (regions != null && regions.Length == 2)
{
    Rect r = regions[0];
    var pixels = new Rect(r.x * atlas.width, r.y * atlas.height,
                          r.width * atlas.width, r.height * atlas.height);
    face.sprite = Sprite.Create(atlas, pixels, Vector2.one * .5f,
                                100, 0, SpriteMeshType.FullRect);
}
```

Use the returned size even if the source was larger. Packing can rescale inputs to fit. Reusing a source texture can return the same rectangle twice. Layout, padding and compressed blocks can differ from the Editor. Recreate sprites that refer to moved regions after repacking. Release the sprites and atlas when the last user finishes.

## Change geometry in C#

For a triangle or a custom outline, pass positions in pixels relative to the sprite rectangle to `Sprite.OverrideGeometry`. The physics outline is separate. Use `OverridePhysicsOutline` for collision points and check [automatic tiling](Panels.md#render-sprites-and-tiles) where applicable. A tight mesh uses a readable alpha mask. Its triangle count and outline simplification can differ from Unity’s importer.

For a mesh that changes while the game runs, use [SpriteDataAccessExtensions](https://docs.unity3d.com/6000.7/Documentation/ScriptReference/U2D.SpriteDataAccessExtensions.html). This example raises the first vertex on a private copy. Keep the copy for later edits and destroy it when finished.

```csharp
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.U2D;

public static class BadgeMesh
{
    public static Sprite RaiseCorner(Sprite original)
    {
        var copy = Object.Instantiate(original);
        var positions = copy.GetVertexAttribute<Vector3>(VertexAttribute.Position);
        var edits = new NativeArray<Vector3>(positions.Length, Allocator.Temp);
        try
        {
            positions.CopyTo(edits);
            edits[0] += Vector3.up * .1f;
            copy.SetVertexAttribute(VertexAttribute.Position, edits);
        }
        finally { edits.Dispose(); }
        return copy;
    }
}
```

- **Units.** Positions in the native stream use local units relative to the pivot. The public `Sprite.vertices` array projects them to XY. Position edits leave the sprite bounds unchanged.
- **Lifetime.** Native views of indices, bind poses and vertex channels are borrowed and read-only. Acquire them again after editing data. Read automatic UVs before keeping other views because the first UV read can rebuild the streams.
- **Topology.** `SetVertexCount` clears existing attributes even at the same count. Supply one value per vertex, then set complete triangles with valid ushort indices. Drawing pauses during an incomplete resize.
- **Channels.** Use Vector3 for position and normal, Vector4 for tangent, Color32 for color, Vector2 for UV0 through UV7 and BoneWeight for weights and indices together. Check `HasVertexAttribute` before reading. The built-in sprite material samples UV0. Additional UV data is available to C#.
- **Rigs.** Use `SetBones`, `SetBindPoses` and the BlendWeight stream together. Keep bone order consistent with the SpriteSkin hierarchy. A rig with invalid indices can render in its bind pose. The Lens skin palette allows up to 255 joints including a possible extra joint for zero weights.
- **Animation.** For repeated motion, set up blend shapes once. Animate `SpriteRenderer.SetBlendShapeWeight` per instance. [Read the Sprite Press C#](https://github.com/sherbondy/unity-polyspecs/blob/main/Playground/Assets/BridgeChecks/Runtime/SpritePressTrial.cs) for sparse frames, per-vertex and per-shape buffer reads and independent clones.
