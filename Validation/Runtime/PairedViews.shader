// Test shader for an ordinary two-texture image effect. The Lens uses
// the explicit PolyImagePass mapping, without compiling Unity shader code.
Shader "Hidden/PolySpecs/PairedViews"
{
    Properties {
        _LowResTexture ("Color", 2D) = "black" {}
        _UITexture ("Overlay", 2D) = "black" {}
    }
    SubShader {
        Pass {
            ZWrite Off Cull Off ZTest Always
            CGPROGRAM
            #pragma vertex vert_img
            #pragma fragment composite
            #include "UnityCG.cginc"
            sampler2D _LowResTexture;
            sampler2D _UITexture;
            fixed4 composite(v2f_img input) : SV_Target {
                float2 coord = input.uv;
                coord.y = 0.5 + (coord.y - 0.5) * _ScreenParams.y / _ScreenParams.x;
                fixed3 base = tex2D(_LowResTexture,coord).rgb;
                fixed4 top = tex2D(_UITexture,coord);
                return fixed4(lerp(base,top.rgb,top.a),1.0);
            }
            ENDCG
        }
    }
}
