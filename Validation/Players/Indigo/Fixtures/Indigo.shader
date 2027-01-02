Shader "PolySpecs/Indigo" {
          Properties {
            [HideInInspector] _MainTex ("Source", 2D) = "white" {}
            _Tint ("Tint", Color) = (1,1,1,1)
            _Amount ("Amount", Range(0,1)) = 0.2
          }
          SubShader {
            Cull Off ZWrite Off ZTest Always
            Pass {
              CGPROGRAM
              #pragma vertex vert_img
              #pragma fragment grade
              #include "UnityCG.cginc"
              uniform sampler2D _MainTex;
              fixed4 _Tint;
              half _Amount;
              fixed4 grade(v2f_img i) : SV_Target {
                  float2 screen = i.uv;
                  fixed4 c = tex2D(_MainTex,screen);
                  return fixed4(lerp(c.rgb, c.rgb*_Tint.rgb, _Amount), c.a);
              }
              ENDCG
            }
          }
          Fallback Off
        }
