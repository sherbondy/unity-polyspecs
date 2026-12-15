Shader "PolySpecs Checks/HarborGrade"
{
    Properties
    {
        _Strength("Strength", Range(0,1)) = 0.62
        _Curve("Response", Range(0,1)) = 0
        _Spread("Spread", Range(0,1)) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" }
        Pass
        {
            Cull Off ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment Harbor
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float _Strength;
                float _Curve;
                float _Spread;
            CBUFFER_END

            float4 Harbor(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float4 c = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, input.texcoord);
                if (_Spread > 0)
                {
                    // Asymmetric so an inverted axis cannot pass this test.
                    float2 d = _BlitTexture_TexelSize.xy;
                    float2 uv = input.texcoord;
                    float4 around =
                        0.35 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + float2(d.x,0)) +
                        0.18 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv - float2(d.x,0)) +
                        0.22 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + float2(0,d.y)) +
                        0.10 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv - float2(0,d.y)) +
                        0.09 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv + d) +
                        0.06 * SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, uv - d);
                    c = lerp(c, around, _Spread);
                }
                float3 theme = float3(0.06,0.02,0.13) + c.gbr * float3(0.81,0.92,0.78);
                float3 rgb = lerp(c.rgb, theme, _Strength);
                return float4(lerp(rgb, rgb * rgb, _Curve), c.a);
            }
            ENDHLSL
        }
    }
}
