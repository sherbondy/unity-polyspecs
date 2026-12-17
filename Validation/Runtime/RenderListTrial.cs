using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

public sealed class RenderListTrial : MonoBehaviour
{
    public Shader shader;
    public Material red;
    public int passes, phase, checks;

    public static int StateChecks()
    {
        int checks = 0;
        void Require(bool pass)
        {
            if (!pass) throw new System.InvalidOperationException("Render-state check " + checks);
            checks++;
        }
        var data = new StencilStateData();
        var stencil = StencilState.defaultValue;
        var block = new RenderStateBlock(RenderStateMask.Nothing);
        Require(!data.overrideStencilState && data.stencilCompareFunction == CompareFunction.Always);
        Require(block.stencilState == stencil && block.depthState == DepthState.defaultValue);
        Require(block.blendState == BlendState.defaultValue && block.rasterState == RasterState.defaultValue);
        stencil.enabled = true;
        stencil.readMask = 7;
        stencil.writeMask = 9;
        stencil.SetCompareFunction(CompareFunction.GreaterEqual);
        stencil.SetPassOperation(StencilOp.IncrementWrap);
        stencil.SetZFailOperation(StencilOp.Invert);
        stencil.SetFailOperation(StencilOp.Replace);
        Require(stencil == new StencilState(true, 7, 9, CompareFunction.GreaterEqual,
            StencilOp.IncrementWrap, StencilOp.Replace, StencilOp.Invert));
        Require(stencil.failOperationBack == StencilOp.Replace && stencil.zFailOperationFront == StencilOp.Invert);
        block.stencilState = stencil;
        block.mask |= RenderStateMask.Stencil;
        var clone = block;
        stencil.passOperationBack = StencilOp.Zero;
        clone.stencilState = stencil;
        Require(block != clone && block.stencilState.passOperationBack == StencilOp.IncrementWrap);
        Require(default(DepthState) != DepthState.defaultValue);
        Require(default(RenderStateBlock).stencilState.readMask == 0);
        var blend = block.blendState;
        var target = blend.blendState3;
        target.sourceColorBlendMode = BlendMode.SrcAlpha;
        blend.blendState3 = target;
        clone.blendState = blend;
        Require(clone.blendState.blendState3.sourceColorBlendMode == BlendMode.SrcAlpha &&
            block.blendState.blendState3.sourceColorBlendMode == BlendMode.One);
        var raster = new RasterState(CullMode.Off, 1, .25f, false);
        Require(!raster.depthClip && raster.offsetUnits == 1 && raster.offsetFactor == .25f);
        return checks;
    }
}
