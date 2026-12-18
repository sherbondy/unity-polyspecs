Shader "PolySpecs Checks/Crosswind"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" }
        Cull Off ZWrite Off ZTest Always
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
        float _Interval;
        float4 ReadPixel(float2 uv, float2 step)
        {
            return SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + step * _Interval * _BlitTexture_TexelSize.xy);
        }
        float4 Across(Varyings pixel) : SV_Target
        {
            float2 uv = pixel.texcoord;
            return 0.125 * ReadPixel(uv, float2(-2,0)) + 0.375 * ReadPixel(uv, 0)
                 + 0.250 * ReadPixel(uv, float2(1,0)) + 0.250 * ReadPixel(uv, float2(3,0));
        }
        float4 Along(Varyings pixel) : SV_Target
        {
            float2 uv = pixel.texcoord;
            return 0.25 * ReadPixel(uv, float2(0,-1)) + 0.25 * ReadPixel(uv, 0)
                 + 0.50 * ReadPixel(uv, float2(0,2));
        }
        ENDHLSL
        Pass
        {
            Name "Across"
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Across
            ENDHLSL
        }
        Pass
        {
            Name "Along"
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Along
            ENDHLSL
        }
    }
}
