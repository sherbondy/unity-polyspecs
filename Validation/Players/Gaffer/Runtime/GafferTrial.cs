using System;
using UnityEngine;
using UnityEngine.Rendering;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class GafferTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
    public float[] samples = new float[2400];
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

    void Range(RenderQueueRange queue)
    {
        Note(queue.lowerBound);
        Note(queue.upperBound);
        Note(queue.GetHashCode() & 65535);
        Note((queue.GetHashCode() >> 16) & 65535);
    }
    void Mask(uint bits)
    {
        Note(bits & 65535);
        Note(bits >> 16);
    }
    void Filter(FilteringSettings filter)
    {
        Range(filter.renderQueueRange);
        Mask((uint)filter.layerMask);
        Mask(filter.renderingLayerMask);
        Mask(filter.batchLayerMask);
        Note(filter.excludeMotionVectorObjects);
        Note(filter.forceAllMotionVectorObjects);
        var bounds = filter.sortingLayerRange;
        Note(bounds.lowerBound);
        Note(bounds.upperBound);
        Mask((uint)bounds.GetHashCode());
        Mask((uint)filter.GetHashCode());
    }
    void Start()
    {
        var lens = new GameObject("Sort view").AddComponent<Camera>();
        lens.enabled = false;
        var pass = new ShaderTagId("UniversalForward");
        var extra = new ShaderTagId("SRPDefaultUnlit");
        for (int i = 0; i < sections.Length; ++i)
        {
            lens.transform.position = new Vector3(i - 6, 2, -3);
            lens.orthographic = i >= 4 && i < 8;
            lens.transparencySortMode = (TransparencySortMode)(i % 4);
            lens.transparencySortAxis = i >= 8 ? Vector3.down : Vector3.right;
            var view = new SortingSettings(lens);
            Note((int)view.criteria); Note((int)view.distanceMetric);
            Note(view.cameraPosition); Note(view.customAxis);
            Note(view.worldToCameraMatrix.m03); Note(view.worldToCameraMatrix.m13);
            Note(view.worldToCameraMatrix.m22); Note(view.worldToCameraMatrix.m23);
            var queue = (i % 3) switch {
                0 => RenderQueueRange.all, 1 => RenderQueueRange.opaque, _ => RenderQueueRange.transparent
            };
            var filter = new FilteringSettings(queue, 1 << (i * 3 % 32), 0x80000001u << (i % 2), i % 3);
            var prior = filter;
            Filter(filter);
            var local = queue;
            local.upperBound = (i * 471 + 810) % 5001;
            local.lowerBound = (i * 523 + 310) % 5001;
            filter.renderQueueRange = local;
            filter.sortingLayerRange = new SortingLayerRange((short)(-51 + i), (short)(97 - i));
            filter.layerMask ^= 0x551;
            filter.batchLayerMask = 7u << i;
            filter.renderingLayerMask ^= 0x114422u;
            filter.forceAllMotionVectorObjects = (i & 1) != 0;
            filter.excludeMotionVectorObjects = !filter.excludeMotionVectorObjects;
            Filter(filter);
            Check(filter != prior && queue == prior.renderQueueRange, "Filter copies");
            var second = prior;
            second.sortingLayerRange = filter.sortingLayerRange;
            Note(second.Equals(prior));
            Note(second.GetHashCode() == prior.GetHashCode());
            Note(second.sortingLayerRange != prior.sortingLayerRange);
            Filter(i % 3 == 0 ? default : i % 3 == 1 ? FilteringSettings.defaultValue : new FilteringSettings(null));
            int rejected = 0;
            try { local.lowerBound = -1; } catch (ArgumentOutOfRangeException) { rejected++; }
            try { local.upperBound = 5001; } catch (ArgumentOutOfRangeException) { rejected++; }
            try { _ = new RenderQueueRange(-1, 2000); } catch (ArgumentOutOfRangeException) { rejected++; }
            try { _ = new RenderQueueRange(2000, 5001); } catch (ArgumentOutOfRangeException) { rejected++; }
            Note(rejected);
            Check(rejected == 4 && local == filter.renderQueueRange, "Invalid queue bounds");
            var sort = new SortingSettings {
                criteria = (i & 1) == 0 ? SortingCriteria.CommonOpaque : SortingCriteria.CommonTransparent,
                distanceMetric = DistanceMetric.CustomAxis,
                customAxis = new Vector3(1, i, 0), cameraPosition = Vector3.one * i,
                worldToCameraMatrix = Matrix4x4.Translate(Vector3.up * i)
            };
            var draw = new DrawingSettings(pass, sort);
            Note(draw.enableInstancing);
            Note(draw.mainLightIndex);
            Note(draw.lodCrossFadeStencilMask);
            Note((int)draw.splitMask);
            Note(draw.overrideMaterialPassIndex); Note(draw.overrideShaderPassIndex);
            Note(draw.GetShaderPassName(1) == default);
            Note(string.IsNullOrEmpty(draw.GetShaderPassName(1).name));
            Note(draw.GetShaderPassName(0).name == "UniversalForward");
            var old = draw;
            draw.SetShaderPassName(i + 1, extra);
            Note(draw != old);
            Note(draw.GetHashCode() == old.GetHashCode());
            Check(old.GetShaderPassName(i + 1) != extra && draw.GetShaderPassName(i + 1) == extra, "Pass copies");
            try { draw.SetShaderPassName(-1, extra); } catch (ArgumentOutOfRangeException) { rejected++; }
            try { _ = draw.GetShaderPassName(16); } catch (ArgumentOutOfRangeException) { rejected++; }
            Note(rejected);
            Check(rejected == 6, "Invalid pass slot");
            var sorting = draw.sortingSettings;
            Note((int)sorting.criteria); Note((int)sorting.distanceMetric);
            Note(sorting.customAxis); Note(sorting.cameraPosition);
            Note(sorting.worldToCameraMatrix.m13);
            sorting.customAxis += Vector3.forward;
            Note(sorting == draw.sortingSettings);
            Note(sorting.GetHashCode() == draw.sortingSettings.GetHashCode());
            draw.enableInstancing = i % 2 == 1;
            draw.lodCrossFadeStencilMask = i * 7;
            draw.mainLightIndex = i;
            draw.sortingSettings = sorting;
            Note(draw.sortingSettings.customAxis);
            Note(draw.lodCrossFadeStencilMask);
            Note(draw.enableInstancing);
            Note(draw.mainLightIndex);
            Note(old.sortingSettings == sort);
            var block = new RenderStateBlock(RenderStateMask.Stencil | RenderStateMask.Depth);
            var stencil = StencilState.defaultValue;
            stencil.enabled = i % 2 == 1;
            stencil.readMask = (byte)(21 + i);
            stencil.SetCompareFunction((CompareFunction)(i % 9));
            stencil.SetPassOperation((StencilOp)(i % 8));
            stencil.failOperationFront = StencilOp.Replace;
            block.stencilState = stencil;
            block.stencilReference = i;
            block.depthState = new DepthState(i % 2 == 0, CompareFunction.Greater);
            var changed = block;
            stencil.writeMask = (byte)(11 + i);
            changed.stencilState = stencil;
            Note(block.stencilState.writeMask);
            Note(changed.stencilState.writeMask);
            Note(block.stencilState.enabled);
            Note(block.depthState.writeEnabled);
            Note((int)block.stencilState.compareFunctionBack);
            Note((int)block.stencilState.passOperationFront);
            Note((int)block.stencilState.failOperationBack);
            Note(block != changed);
            Note(block.GetHashCode() != changed.GetHashCode());
            Check(block != changed && draw.sortingSettings != old.sortingSettings, "Independent state");
            End();
        }
        Destroy(lens.gameObject);
        complete = true;
    }
}
