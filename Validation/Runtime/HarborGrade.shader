Shader "PolySpecs Checks/HarborGrade"
{
    Properties
    {
        _Strength("Strength", Range(0,1)) = 0.62
        _Curve("Response", Range(0,1)) = 0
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
            CBUFFER_END

            float4 Harbor(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                float4 c = SAMPLE_TEXTURE2D_X(_BlitTexture, sampler_LinearClamp, input.texcoord);
                float3 theme = float3(0.06,0.02,0.13) + c.gbr * float3(0.81,0.92,0.78);
                float3 rgb = lerp(c.rgb, theme, _Strength);
                return float4(lerp(rgb, rgb * rgb, _Curve), c.a);
            }
            ENDHLSL
        }
    }
}
