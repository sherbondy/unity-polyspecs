using System;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class WaterTrial : MonoBehaviour
{
    public Camera scope;
    public ReflectionProbe box;
    public MeshRenderer plate;
    public Camera capture;
    public RenderTexture live;
    public void Capture()
    {
        var layout = new RenderTextureDescriptor(64,64,RenderTextureFormat.ARGB32,24);
        layout.dimension = TextureDimension.Cube;
        live = new RenderTexture(layout);
        if (!live.Create() || !capture.RenderToCubemap(live)) throw new InvalidOperationException("Cube camera");
        box.customBakedTexture = live;
    }
    public int step;

    public void SetPose(int index)
    {
        var angles = index < 4 ? new Vector3(0, 90 * index, 0) : new Vector3(index == 4 ? 90 : -90, 0, 0);
        var q = Quaternion.Euler(angles);
        plate.transform.rotation = q;
        scope.transform.SetPositionAndRotation(q * (Vector3.back * 3), q);
        step = index;
    }
    void Start() { SetPose(0); Capture(); }
    int tick;
    void Update()
    {
        ++tick;
        if (tick % 12 == 0 && tick <= 60) SetPose(tick / 12);
    }
}
