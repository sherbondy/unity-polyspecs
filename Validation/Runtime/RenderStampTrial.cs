using UnityEngine;
using UnityEngine.Rendering;

public sealed class RenderStampTrial : MonoBehaviour
{
    public Mesh box;
    public MeshRenderer source;
    public Material red, green, yellow, cyan;
    public RenderTexture separate, tint;
    public int raster, extra, unsafeDraw, shadowInputs;
    RTHandle handle, copy;

    public RTHandle Copy()
    {
        if (copy == null) copy = RTHandles.Alloc(tint);
        return copy;
    }

    public RTHandle Output()
    {
        if (handle == null) handle = RTHandles.Alloc(separate);
        return handle;
    }
    public void OnDisable()
    {
        if (handle != null) handle.Release();
        handle = null;
        if (copy != null) copy.Release();
        copy = null;
    }
}
