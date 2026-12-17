using System;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class MirrorTrial : MonoBehaviour
{
    public Camera scope;
    public ReflectionProbe box;
    public MeshRenderer plate;
    public Cubemap pixels;
    public int step;

    public void SetPose(int index)
    {
        var angles = index < 4 ? new Vector3(0, 90 * index, 0) : new Vector3(index == 4 ? 90 : -90, 0, 0);
        var q = Quaternion.Euler(angles);
        plate.transform.rotation = q;
        scope.transform.SetPositionAndRotation(q * (Vector3.back * 3), q);
        step = index;
    }
    void Start() => SetPose(0);
    int tick;
    void Update()
    {
        ++tick;
        if (tick % 10 == 0 && tick <= 50) SetPose(tick / 10);
    }
}
