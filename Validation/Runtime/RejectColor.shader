// Negative controls for the standalone renderer. Kept out of the sample ZIP.
Shader "PolySpecs Checks/RejectColor"
{
    Properties { _Case("Case", Float) = 0 }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Reject
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            float _Case;
            float4 Reject(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float2 uv = input.texcoord;
                float4 c = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv);
                if (_Case == 1) return c * 1.4;
                if (_Case == 2) return SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + 2 * _BlitTexture_TexelSize.xy);
                if (_Case == 3) return c * uv.x;
                if (_Case == 4)
                {
                    float4 other = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + _BlitTexture_TexelSize.xy);
                    return min(c, other);
                }
                return c * c * c;
            }
            ENDHLSL
        }
    }
}
