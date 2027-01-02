using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;

// Keep each shadow split with the light that produced it. Unity can reorder
// lights of one type as its culling jobs finish.
public sealed class EclipseTrial : MonoBehaviour
{
    public Camera output;
    public Light sun, spot, local;
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[2048];
    public string failure;
    public bool complete;
    int tick;
    void OnEnable() { RenderPipelineManager.beginCameraRendering += Draw; }
    void OnDisable() { RenderPipelineManager.beginCameraRendering -= Draw; }
    void Update()
    {
        if (!complete && ++tick > 30) failure = "Missing camera callback";
    }
    void Check(bool ok)
    {
        if (!ok) throw new Exception("Shadow culling contract");
        checks++;
        Record(ok ? 1 : 0);
    }
    void Record(float value) { samples[count++] = value; }
    void Point(Vector3 point) { Record(point.x); Record(point.y); Record(point.z); }
    void Face(Plane p) { Point(p.normal); Record(p.distance); }
    void Matrix(Matrix4x4 m)
    {
        for (int i = 0; i < 16; i++) Record(m[i]);
    }
    void Split(Matrix4x4 view, Matrix4x4 projection, ShadowSplitData data)
    {
        Matrix(view);
        Matrix(projection);
        Matrix(data.cullingMatrix);
        var sphere = data.cullingSphere;
        Point(sphere);
        // A non-directional split uses negative infinity for its absent
        // sphere radius. Preserve the sentinel separately from finite radii.
        bool absent = float.IsNegativeInfinity(sphere.w);
        Record(absent ? 1 : 0);
        Record(absent ? 0 : sphere.w);
        Record(data.cullingNearPlane);
        Record(data.shadowCascadeBlendCullingFactor);
        Record(data.cullingPlaneCount);
        for (int i = 0; i < data.cullingPlaneCount; i++) Face(data.GetCullingPlane(i));
    }
    int Find(NativeArray<VisibleLight> list, Light lamp)
    {
        for (int i = 0; i < list.Length; i++)
            if (list[i].light == lamp) return i;
        throw new Exception("Missing light");
    }
    void BoundsFor(CullingResults result, int light)
    {
        bool valid = result.GetShadowCasterBounds(light, out var box);
        Record(valid ? 1 : 0);
        if (!valid) return;
        Point(box.center);
        Point(box.size);
    }
    void Draw(ScriptableRenderContext context, Camera camera)
    {
        if (complete || camera != output || tick == 0 || !string.IsNullOrEmpty(failure)) return;
        try
        {
            Check(camera.TryGetCullingParameters(false, out var p));
            p.cullingOptions |= CullingOptions.ShadowCasters;
            p.shadowDistance = stage == 3 ? 9f : 20f;
            p.shadowNearPlaneOffset = stage == 4 ? 1.5f : 0;
            p.conservativeEnclosingSphere = false;
            var result = context.Cull(ref p);
            var lights = result.visibleLights;
            int key = Find(lights, sun), cone = Find(lights, spot), bulb = Find(lights, local);
            BoundsFor(result, key);
            BoundsFor(result, cone);
            BoundsFor(result, bulb);
            Check(result.ComputeSpotShadowMatricesAndCullingPrimitives(cone, out var view, out var projection, out var split));
            Split(view, projection, split);
            Check(result.ComputePointShadowMatricesAndCullingPrimitives(bulb, (CubemapFace)stage,
                stage == 2 ? 1.5f : 0, out view, out projection, out split));
            Split(view, projection, split);
            int parts = stage < 3 ? 3 : 1;
            var ratios = new Vector3(.3f, .6f, .85f);
            Check(result.ComputeDirectionalShadowMatricesAndCullingPrimitives(key, stage % parts, parts, ratios,
                512, .2f, out view, out projection, out split));
            Split(view, projection, split);
            // Exercise the compatibility path still used by older URP passes.
#pragma warning disable CS0618
            var draw = new ShadowDrawingSettings(result, key)
            {
                useRenderingLayerMaskTest = true,
                splitIndex = stage % parts,
                splitData = split,
                batchLayerMask = 7
            };
            var copy = draw;
            Check(draw.Equals(copy) && draw.GetHashCode() == copy.GetHashCode() && draw.cullingResults == result);
            var changed = copy.splitData;
            changed.shadowCascadeBlendCullingFactor = .625f;
            changed.SetCullingPlane(0, new Plane(Vector3.right, 2));
            copy.splitData = changed;
            Check(copy != draw && copy.splitData.GetCullingPlane(0).distance == 2 && draw.splitData == split);
#pragma warning restore CS0618
            sections[stage++] = count;
            complete = stage == sections.Length;
        }
        catch (Exception e) { failure = "Draw " + stage + " " + e.Message; }
    }
}
