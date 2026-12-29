using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class HearthTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[19];
    public float[] samples = new float[6144];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    MaterialPropertyBlock probes;
    SphericalHarmonicsL2[] coeffs;
    Vector4[] shadows;

    SphericalHarmonicsL2 ColorProbe(int slot)
    {
        var p = new SphericalHarmonicsL2();
        for (int c = 0; c < 3; c++)
            for (int i = 0; i < 9; i++)
                p[c,i] = (slot * 0.03125f + c * 0.25f) * (i % 2 == 0 ? i + 1 : -i);
        return p;
    }
    void ReadProbes()
    {
        var names = new[]{"unity_SHAr", "unity_SHAg", "unity_SHAb", "unity_SHBr", "unity_SHBg", "unity_SHBb", "unity_SHC", "unity_ProbesOcclusion"};
        foreach (var name in names)
        {
            var id = Shader.PropertyToID(name);
            var col = probes.GetVectorArray(id);
            Note(col == null);
            Note(col == null ? 0 : col.Length);
            for (int i = 0; i < 4; i++)
            {
                var value = col != null && i < col.Length ? col[i] : Vector4.zero;
                Note(value.x); Note(value.y); Note(value.z); Note(value.w);
            }
        }
        Note(probes.isEmpty);
    }

    public Light lamp;
    public Texture2D mask;
    Light spare, child;
    CommandBuffer gate, post;
    int tick;

    void Inspect(Light light)
    {
        Note(light.enabled);
        Note(light.isActiveAndEnabled);
        Note((int)light.type);
        Note(light.spotAngle); Note(light.innerSpotAngle); Note(light.range);
        Note(light.dilatedRange); Note(light.intensity); Note(light.bounceIntensity);
        var color = light.color;
        Note(color.r); Note(color.g); Note(color.b); Note(color.a);
        Note(light.colorTemperature); Note(light.useColorTemperature);
        Note((int)light.lightUnit); Note(light.luxAtDistance); Note(light.enableSpotReflector);
        Note(light.areaSize); Note(light.shapeRadius);
        Note(light.cookie != null); Note(light.cookie == mask); Note(light.cookieSize2D);
        Note((int)light.shadows); Note(light.shadowStrength); Note(light.shadowBias);
        Note(light.shadowNormalBias); Note(light.shadowNearPlane);
        Note((int)light.shadowResolution); Note(light.shadowCustomResolution);
        Note(light.cullingMask); Note(light.renderingLayerMask); Note((int)light.renderMode);
        Note((int)light.lightShadowCasterMode); Note(light.forceVisible);
        Note(light.useViewFrustumForShadowCasterCull);
        Note(light.useBoundingSphereOverride);
        var sphere = light.boundingSphereOverride;
        Note(sphere.x); Note(sphere.y); Note(sphere.z); Note(sphere.w);
        Note(light.useShadowMatrixOverride);
        var matrix = light.shadowMatrixOverride;
        for (int i = 0; i < 16; ++i) Note(matrix[i]);
        var dist = light.layerShadowCullDistances;
        Note(dist.Length);
        for (int i = 0; i < dist.Length; ++i) Note(dist[i]);
        var output = light.bakingOutput;
        Note(output.probeOcclusionLightIndex); Note(output.occlusionMaskChannel);
        Note((int)output.lightmapBakeType); Note((int)output.mixedLightingMode); Note(output.isBaked);
    }

    void ObserveMatches(LightType type, int layer)
    {
#pragma warning disable CS0618
        var lights = Light.GetLights(type, layer);
#pragma warning restore CS0618
        Note(lights.Length);
        Note(Array.IndexOf(lights, lamp) >= 0);
        Note(Array.IndexOf(lights, spare) >= 0);
        Note(Array.IndexOf(lights, child) >= 0);
    }

    void ObserveBuffers(Light light, LightEvent evt)
    {
        var items = light.GetCommandBuffers(evt);
        Note(light.commandBufferCount);
        Note(items.Length);
        for (int i = 0; i < items.Length; ++i)
        {
            Note(items[i] == gate); Note(items[i] == post);
        }
    }

    void Update()
    {
        if (complete) return;
        switch (tick++)
        {
            case 0:
                Check(lamp.cookie == mask && mask != null, "Serialized cookie identity");
                Inspect(lamp);
                spare = new GameObject("Reserve").AddComponent<Light>();
                Inspect(spare);
                ObserveMatches(LightType.Spot, 0);
                ObserveMatches(LightType.Spot, 9);
                ObserveMatches(LightType.Point, 10);
                break;
            case 1:
                spare.type = LightType.Spot;
                spare.spotAngle = 55; spare.innerSpotAngle = 26;
                spare.lightUnit = LightUnit.Lumen;
                spare.enableSpotReflector = true; spare.luxAtDistance = .45f;
                spare.renderingLayerMask = 13; spare.cullingMask = 1 << 9;
                spare.renderMode = LightRenderMode.ForceVertex;
                spare.shadows = LightShadows.Hard;
                spare.shadowNearPlane = .125f; spare.shadowCustomResolution = 512;
                spare.shadowResolution = LightShadowResolution.High;
                spare.shadowBias = .05f; spare.shadowNormalBias = .1f;
                spare.shadowStrength = .625f;
                spare.lightShadowCasterMode = LightShadowCasterMode.DistanceShadowMask;
                spare.bounceIntensity = .25f;
                spare.cookie = lamp.cookie;
                spare.cookieSize2D = new Vector2(3.75f, 6);
                spare.colorTemperature = 4200; spare.useColorTemperature = true;
                spare.areaSize = new Vector2(2, 3); spare.shapeRadius = .375f;
                spare.forceVisible = true;
                spare.useViewFrustumForShadowCasterCull = false;
                spare.boundingSphereOverride = new Vector4(-2, 4, 1, 24);
                spare.useBoundingSphereOverride = true;
                spare.shadowMatrixOverride = Matrix4x4.TRS(new Vector3(1,2,3), Quaternion.identity, new Vector3(2,3,4));
                spare.useShadowMatrixOverride = true;
                spare.bakingOutput = new LightBakingOutput { probeOcclusionLightIndex = 5, occlusionMaskChannel = 1,
                    lightmapBakeType = LightmapBakeType.Mixed, mixedLightingMode = MixedLightingMode.Shadowmask, isBaked = true };
                var distances = new float[32];
                for (int i = 0; i < 32; ++i) distances[i] = (i + 1) * .75f;
                spare.layerShadowCullDistances = distances;
                distances[0] = 88;
                spare.layerShadowCullDistances[1] = 99;
                Inspect(spare);
                Check(spare.cookie == mask, "Texture sharing");
                ObserveMatches(LightType.Spot, 9);
                ObserveMatches(LightType.Spot, 10);
                spare.enabled = false;
                ObserveMatches(LightType.Spot, 9);
                break;
            case 2:
                spare.enabled = true;
                child = Instantiate(spare);
                child.transform.position = Vector3.left;
                Check(child != spare, "Independent clone");
                Inspect(child);
                child.gameObject.SetActive(false);
                ObserveMatches(LightType.Spot, 9);
                child.gameObject.SetActive(true);
                ObserveMatches(LightType.Spot, 9);
                var revised = child.layerShadowCullDistances;
                revised[0] = 3; child.layerShadowCullDistances = revised;
                child.cookie = null;
                child.cookieSize2D = new Vector2(1,2);
                Inspect(spare);
                Inspect(child);
                break;
            case 3:
                child.Reset();
                Inspect(child);
                ObserveMatches(LightType.Point, 0);
                child.enabled = false; child.type = LightType.Directional;
                child.cookie = mask;
                child.color = new Color(.2f,.4f,.7f,.5f);
                child.useColorTemperature = true;
                child.lightUnit = LightUnit.Lux;
                Inspect(child);
                break;
            case 4:
                child.enabled = true;
                child.type = LightType.Point;
                child.cookie = null;
                child.lightUnit = LightUnit.Candela;
                child.range = 5; child.shapeRadius = 1.25f;
                Inspect(child);
                child.range = 20;
                Inspect(child);
                break;
            case 5:
                child.type = LightType.Rectangle; child.areaSize = new Vector2(2, 5);
                child.lightUnit = LightUnit.Nits;
                Inspect(child);
                child.type = LightType.Disc; child.areaSize = new Vector2(5, 6);
                Inspect(child);
                child.type = LightType.Tube; child.areaSize = new Vector2(3, 4);
                Inspect(child);
                break;
            case 6:
                child.type = LightType.Pyramid;
                child.spotAngle = 42; child.areaSize = new Vector2(1, 1.5f);
                Inspect(child);
                child.type = LightType.Box;
                Inspect(child);
                child.type = LightType.Spot;
                child.intensity = -2; child.range = -.25f; child.shapeRadius = -1;
                child.spotAngle = 210; child.innerSpotAngle = 197;
                child.shadowStrength = 2; child.shadowBias = -1; child.shadowNormalBias = 5;
                child.shadowNearPlane = .001f; child.colorTemperature = 384;
                child.bounceIntensity = -2;
                Inspect(child);
                child.Reset(); child.enabled = false;
                break;
            case 7:
                gate = new CommandBuffer { name = "Gate" };
                post = new CommandBuffer { name = "Post" };
                int gain = Shader.PropertyToID("_HearthGain");
                gate.SetGlobalFloat(gain, .25f);
                post.SetGlobalFloat(gain, .625f);
                lamp.AddCommandBuffer(LightEvent.BeforeShadowMap, gate);
                lamp.AddCommandBuffer(LightEvent.BeforeShadowMap, post);
                lamp.AddCommandBuffer(LightEvent.BeforeShadowMap, gate);
                lamp.AddCommandBuffer(LightEvent.BeforeShadowMapPass, post, ShadowMapPass.Spotlight);
                spare.AddCommandBuffer(LightEvent.AfterShadowMap, gate);
                ObserveBuffers(lamp, LightEvent.BeforeShadowMap);
                ObserveBuffers(lamp, LightEvent.BeforeShadowMapPass);
                ObserveBuffers(spare, LightEvent.AfterShadowMap);
                Check(spare.commandBufferCount == 1, "Independent light queues");
                break;
            case 8:
                lamp.RemoveCommandBuffer(LightEvent.BeforeShadowMap, gate);
                ObserveBuffers(lamp, LightEvent.BeforeShadowMap);
                lamp.RemoveCommandBuffers(LightEvent.BeforeShadowMap);
                ObserveBuffers(lamp, LightEvent.BeforeShadowMap);
                ObserveBuffers(lamp, LightEvent.BeforeShadowMapPass);
                spare.RemoveAllCommandBuffers();
                ObserveBuffers(spare, LightEvent.AfterShadowMap);
                lamp.RemoveAllCommandBuffers();
                ObserveBuffers(lamp, LightEvent.BeforeShadowMapPass);
                gate.Release(); post.Release();
                spare.Reset();
                Inspect(spare);
                Destroy(child.gameObject);
                break;
            case 9:
                ObserveMatches(LightType.Point, 0);
                ObserveMatches(LightType.Spot, 0);
                lamp.cookieSize2D = new Vector2(5, 4);
                lamp.type = LightType.Directional;
                lamp.shadows = LightShadows.None;
                Inspect(lamp);
                Check(child == null, "Deferred destruction");
                break;
            case 10:
                probes = new MaterialPropertyBlock();
                coeffs = new[]{ColorProbe(1),ColorProbe(2),ColorProbe(3),ColorProbe(4)};
                shadows = new[]{Vector4.one,new Vector4(.2f,.4f,.6f,.8f),Vector4.zero,new Vector4(0,1,1,0)};
                probes.CopySHCoefficientArraysFrom(coeffs);
                probes.CopyProbeOcclusionArrayFrom(shadows);
                ReadProbes();
                break;
            case 11:
                probes.CopySHCoefficientArraysFrom(coeffs, 2, 1, 2);
                probes.CopyProbeOcclusionArrayFrom(shadows, 0, 2, 1);
                ReadProbes();
                break;
            case 12:
                var table = new System.Collections.Generic.List<SphericalHarmonicsL2>(coeffs);
                var items = new System.Collections.Generic.List<Vector4>(shadows);
                probes.CopySHCoefficientArraysFrom(table);
                probes.CopyProbeOcclusionArrayFrom(items);
                probes.CopySHCoefficientArraysFrom(table, 1, 0, 3);
                probes.CopyProbeOcclusionArrayFrom(items, 2, 0, 2);
                table[1] = ColorProbe(7);
                items[2] = Vector4.one;
                ReadProbes();
                break;
            case 13:
                probes.Clear();
                Check(probes.isEmpty,"No lighting overrides");
                probes.CopySHCoefficientArraysFrom(coeffs, 1, 0, 1);
                probes.CopyProbeOcclusionArrayFrom(shadows, 3, 0, 1);
                ReadProbes();
                break;
            case 14:
                spare.spotAngle=-10;spare.innerSpotAngle=-4;
                spare.shadowNearPlane=-1;
                spare.shapeRadius=-3; spare.areaSize=new Vector2(-1,2);
                spare.cookieSize2D=new Vector2(0,-2);
                spare.luxAtDistance=-4;
                spare.shadowStrength=-.25f;
                spare.intensity=10;spare.range=0;
                Inspect(spare);
                spare.innerSpotAngle=80;
                spare.shadowNearPlane=1.5f;
                spare.type=LightType.Spot;
                spare.spotAngle=15;
                Inspect(spare);
                spare.areaSize=new Vector2(8,3);
                spare.range=3.25f;spare.type=LightType.Disc;
                Inspect(spare);
                break;
            case 15:
                spare.enabled=false;
                spare.layerShadowCullDistances=lamp.layerShadowCullDistances;
                var alter=spare.layerShadowCullDistances;
                alter[1]=7;
                spare.layerShadowCullDistances=alter;
                spare.Reset();
                Inspect(spare);
                break;
            case 16:
                gate=new CommandBuffer { name="Lookup" };
                lamp.AddCommandBuffer(LightEvent.AfterShadowMap,gate);
                var a=lamp.GetCommandBuffers(LightEvent.AfterShadowMap)[0];
                var b=lamp.GetCommandBuffers(LightEvent.AfterShadowMap)[0];
                Note(a==gate);Note(a==b);Note(a.name==gate.name);
                a.name="Alias";
                Note(gate.name=="Alias");Note(b.name=="Alias");
                lamp.RemoveCommandBuffer(LightEvent.AfterShadowMap,b);
                Note(lamp.commandBufferCount);
                lamp.RemoveAllCommandBuffers();
                var cam=Camera.main;
                cam.AddCommandBuffer(CameraEvent.AfterEverything,gate);
                var c=cam.GetCommandBuffers(CameraEvent.AfterEverything)[0];
                var d=cam.GetCommandBuffers(CameraEvent.AfterEverything)[0];
                Note(c==gate);Note(c==d);Note(c.name==gate.name);
                c.name="Camera";
                Note(gate.name=="Camera");Note(d.name=="Camera");
                cam.RemoveCommandBuffer(CameraEvent.AfterEverything,d);
                Note(cam.commandBufferCount);
                cam.RemoveAllCommandBuffers();
                gate.Release();
                break;
            case 17:
                spare.enabled=true;
                spare.spotAngle=8; spare.range=2;
                spare.shadowNearPlane=-1; spare.luxAtDistance=-3;
                spare.colorTemperature=-100;
                spare.shadowNormalBias=-2; spare.shadowBias=2;
                spare.intensity=-1; spare.bounceIntensity=-2;
                Inspect(spare);
                spare.innerSpotAngle=45;
                spare.spotAngle=2;
                spare.shadowNearPlane=10;
                Inspect(spare);
                spare.range=300; spare.innerSpotAngle=1;
                spare.shadowNearPlane=-1; spare.colorTemperature=52000;
                spare.shadowNormalBias=8; spare.shadowBias=-1;
                spare.spotAngle=240; spare.bounceIntensity=12;
                Inspect(spare);
                break;
            case 18:
                foreach (float size in new[]{0f, .5f, 4f, 15f}) {
                    spare.range=size;
                    spare.shadowNearPlane=-1;
                    Note(spare.shadowNearPlane);
                    spare.shadowNearPlane=.0001f;
                    Note(spare.shadowNearPlane);
                    spare.shadowNearPlane=123f;
                    Note(spare.shadowNearPlane);
                }
                spare.luxAtDistance=-2;
                spare.type=LightType.Directional;
                Inspect(spare);
                spare.spotAngle=.2f;
                spare.innerSpotAngle=.5f;
                spare.range=-10;
                spare.shadowStrength=2;
                Inspect(spare);
                complete = true;
                break;
        }
        End();
    }
}
