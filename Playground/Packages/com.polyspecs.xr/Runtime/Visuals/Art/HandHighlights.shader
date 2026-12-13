Shader "PolySpecs/Hand Highlights" {
    Properties {
        _CombinedFingerIndexHighlightMask ("Finger bits (R), strength (G)", 2D) = "black" {}
        _MainColor ("Palm", Color) = (.11,.14,.17,.7)
        _EdgeColor ("Edge", Color) = (.7,1,.93,1)
        _EdgeHighlightPower ("Edge power", Range(.1,10)) = 3
        _ThumbColor ("Thumb", Color) = (1,.8,.2,0)
        _FingerColor_1 ("Index", Color) = (.08,1,.74,1)
        _FingerColor_2 ("Middle", Color) = (.3,.8,1,0)
        _FingerColor_3 ("Ring", Color) = (.9,.35,.8,0)
        _FingerColor_4 ("Little", Color) = (1,.4,.18,0)
    }
    SubShader {
        Tags { "Queue"="Transparent" "RenderType"="Transparent" }
        Pass {
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            sampler2D _CombinedFingerIndexHighlightMask;
            float4 _MainColor,_EdgeColor,_ThumbColor,_FingerColor_1,_FingerColor_2,_FingerColor_3,_FingerColor_4;
            float _EdgeHighlightPower;
            struct Out { float4 pos : SV_POSITION; float3 normal : TEXCOORD0; float3 view : TEXCOORD1; float2 uv : TEXCOORD2; };
            Out vert(appdata_base v) {
                Out o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.view = WorldSpaceViewDir(v.vertex);
                o.uv = v.texcoord.xy;
                return o;
            }
            float4 frag(Out i) : SV_Target {
                float2 mask = tex2D(_CombinedFingerIndexHighlightMask,i.uv).rg;
                float bits = floor(mask.x*255+.5);
                float4 ink = _ThumbColor*fmod(bits,2)
                    + _FingerColor_1*fmod(floor(bits/2),2)
                    + _FingerColor_2*fmod(floor(bits/4),2)
                    + _FingerColor_3*fmod(floor(bits/8),2)
                    + _FingerColor_4*fmod(floor(bits/16),2);
                float weight = saturate(ink.a*mask.y);
                float4 tint = float4(lerp(_MainColor.rgb,ink.rgb,weight),max(_MainColor.a,weight));
                float edge = pow(saturate(1-abs(dot(normalize(i.normal),normalize(i.view)))),max(.001,_EdgeHighlightPower));
                return lerp(tint,_EdgeColor,edge);
            }
            ENDCG
        }
    }
}
