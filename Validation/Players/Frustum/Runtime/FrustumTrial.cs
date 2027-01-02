using System;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;

// Read camera data, change a copy and run a second cull in a URP callback.
// Light order within a type can differ even between Unity player launches.
public sealed class FrustumTrial : MonoBehaviour
{
    public Camera output;
    public Light sun, spot, local;
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[4096];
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
        if (!ok) throw new Exception("Culling contract");
        checks++;
        Record(ok ? 1 : 0);
    }
    void Record(float value) { samples[count++] = value; }
    void Point(Vector3 point) { Record(point.x); Record(point.y); Record(point.z); }
    void Face(Plane p) { Point(p.normal); Record(p.distance); }
    void Describe(NativeArray<VisibleLight> list, Light target)
    {
        for (int i = 0; i < list.Length; i++)
        {
            var a = list[i];
            if (a.light != target) continue;
            Check(a.lightType == target.type && a.Equals(list[i]));
            var c = a.finalColor;
            Record(c.r); Record(c.g); Record(c.b); Record(c.a);
            Record(a.range); Record(a.spotAngle); Record(a.innerSpotAngle); Record(a.shapeRadius);
            var b = a.screenRect;
            Record(b.x); Record(b.y); Record(b.width); Record(b.height);
            Point(a.localToWorldMatrix.GetColumn(3));
            Record(a.intersectsNearPlane ? 1 : 0);
            Record(a.intersectsFarPlane ? 1 : 0);
            Record(a.forcedVisible ? 1 : 0);
            return;
        }
        Record(-1);
    }
    bool tracking;
    int countAtSubmit;
    void OnRenderObject()
    {
        if (!tracking) return;
        countAtSubmit++;
        Record(Shader.GetGlobalFloat("_FrustumStep"));
        Point(Shader.GetGlobalVector("_WorldSpaceCameraPos"));
        Record(Shader.GetGlobalMatrix("unity_MatrixV").m23);
    }
    void SubmitView(ScriptableRenderContext context, Camera camera)
    {
        Check(context.HasInvokeOnRenderObjectCallbacks());
        countAtSubmit = 0;
        Shader.SetGlobalFloat("_FrustumStep", -20);
        tracking = true;
        try
        {
            if (stage == 0) context.SetupCameraProperties(camera);
            else context.SetupCameraProperties(camera, false, 0);
            using (var buffer = new CommandBuffer())
            {
                buffer.SetGlobalFloat("_FrustumStep", stage + 1);
                context.ExecuteCommandBuffer(buffer);
                buffer.Clear();
                context.InvokeOnRenderObjectCallback();
                if (stage == 1) buffer.SetViewMatrix(Matrix4x4.Translate(new Vector3(3, 10, 8)));
                if (stage == 2) buffer.SetProjectionMatrix(Matrix4x4.Perspective(45, 1.5f, .5f, 53));
                buffer.InvokeOnRenderObjectCallbacks();
                buffer.SetGlobalFloat("_FrustumStep", stage + 2);
                context.ExecuteCommandBuffer(buffer);
                buffer.Clear();
            }
            context.InvokeOnRenderObjectCallback();
            Check(countAtSubmit == 0 && Shader.GetGlobalFloat("_FrustumStep") == -20);
            context.Submit();
            Check(countAtSubmit == 3 && Shader.GetGlobalFloat("_FrustumStep") == stage + 2);
            Record(Shader.GetGlobalMatrix("unity_MatrixVP").m33);
            Record(Shader.GetGlobalMatrix("unity_MatrixInvV").m23);
            Record(Shader.GetGlobalMatrix("unity_WorldToCamera").m23);
            Record(Shader.GetGlobalMatrix("unity_CameraToWorld").m23);
            Point(Shader.GetGlobalVector("_ProjectionParams"));
            Point(Shader.GetGlobalVector("unity_OrthoParams"));
            Point(Shader.GetGlobalVector("_ScreenParams"));
            if (stage == 1 || stage == 2)
            {
                context.SetupCameraProperties(camera);
                context.Submit();
            }
        }
        finally { tracking = false; }
    }
    void Draw(ScriptableRenderContext context, Camera camera)
    {
        if (complete || camera != output || tick == 0 || !string.IsNullOrEmpty(failure)) return;
        try
        {
            Check(camera.TryGetCullingParameters(false, out var p));
            var source = p;
            var lod = p.lodParameters;
            Check(lod.Equals(source.lodParameters));
            Point(lod.cameraPosition);
            Record(lod.orthoSize); Record(lod.fieldOfView); Record(lod.cameraPixelHeight);
            Record(p.cullingPlaneCount); Record(p.splitPlaneCount); Record(p.shadowDistance);
            var info = p.cameraProperties;
            for (int i = 0; i < 6; i++)
            {
                Face(p.GetCullingPlane(i));
                Face(info.GetShadowCullingPlane(i));
                Face(info.GetCameraCullingPlane(i));
            }
            var face = new Plane(Vector3.up, 2);
            info.SetCameraCullingPlane(2, face);
            info.SetShadowCullingPlane(5, face);
            Check(!info.Equals(p.cameraProperties));
            var modified = p;
            modified.splitPlaneCount = 1;
            modified.SetSplitCullingPlane(0, face);
            modified.SetLayerCullingDistance(11, 42);
            modified.cameraProperties = info;
            Check(modified.GetSplitCullingPlane(0).Equals(face) && modified.cameraProperties.Equals(info));
            Check(p.GetLayerCullingDistance(11) != 42 && p.Equals(source));
            bool threw = false;
            try { modified.GetSplitCullingPlane(1); } catch (ArgumentOutOfRangeException) { threw = true; }
            Check(threw);
            if (stage == 1) p.maximumVisibleLights = 1;
            if (stage == 2) p.cullingOptions &= ~CullingOptions.NeedsLighting;
            if (stage == 3) p.cullingOptions |= CullingOptions.DisablePerObjectCulling;
            if (stage == 4) p.cullingMask = 1u << 3;
            if (stage == 5) p.cullingOptions &= ~CullingOptions.NeedsReflectionProbes;
            var result = context.Cull(ref p);
            var lights = result.visibleLights;
            Check(result.Equals(result) && !result.Equals(default(CullingResults)));
            Record(lights.Length); Record(result.visibleOffscreenVertexLights.Length);
            Record(result.visibleReflectionProbes.Length);
            Record(result.lightIndexCount); Record(result.reflectionProbeIndexCount);
            Check(result.lightAndReflectionProbeIndexCount == result.lightIndexCount + result.reflectionProbeIndexCount);
            Describe(lights, sun); Describe(lights, spot); Describe(lights, local);
            var map = result.GetLightIndexMap(Allocator.Temp);
            var probes = result.GetReflectionProbeIndexMap(Allocator.Temp);
            try
            {
                Record(map.Length); Record(probes.Length);
                for (int i = 0; i < map.Length; i++) Check(map[i] == i);
                if (map.Length > 0) map[0] = -1;
                result.SetLightIndexMap(map);
                result.SetReflectionProbeIndexMap(probes);
                Record(result.lightIndexCount);
                var other = result.GetLightIndexMap(Allocator.Temp);
                try { if (map.Length > 0) Check(other[0] == -1); }
                finally { other.Dispose(); }
            }
            finally { map.Dispose(); probes.Dispose(); }
            SubmitView(context, camera);
            sections[stage++] = count;
            complete = stage == sections.Length;
        }
        catch (Exception e) { failure = "Draw " + stage + " " + e.Message; }
    }
}
