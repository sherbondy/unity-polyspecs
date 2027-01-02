Shader "PolySpecs/ColorStudy"
{
    Properties
    {
        _Exposure("Exposure", Range(0, 3)) = 1
        _Mix("Strength", Float) = 0.5
        _Lift("Lift", Vector) = (0,0,0,0)
        _Tone("Tone", Color) = (1,1,1,1)
    }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" }
        Pass
        {
            ZWrite Off ZTest Always Cull Off Blend Off
            HLSLPROGRAM
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
            #pragma vertex Vert
            #pragma fragment Tint
            CBUFFER_START(UnityPerMaterial)
                float4 _Tone;
                float4 _Lift;
                float _Mix;
                float _Exposure;
            CBUFFER_END

            float4 Tint(Varyings v) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(v);
                float4 source = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, v.texcoord);
                float3 adjusted = source.rgb * _Tone.rgb * _Exposure + _Lift.rgb;
                return float4(lerp(source.rgb, adjusted, saturate(_Mix)), source.a * _Tone.a);
            }
            ENDHLSL
        }
    }
}
