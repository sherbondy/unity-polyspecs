Shader "PolySpecs/Hand Highlights" {
    Properties {
        _CombinedFingerIndexHighlightMask ("Finger bits (R), strength (G)", 2D) = "black" {}
        _MainColor ("Palm", Color) = (.11,.14,.17,.7)
        _EdgeColor ("Edge", Color) = (.7,1,.93,1)
        _EdgeHighlightPower ("Edge power", Range(.1,10)) = 3
        _FadeCenter ("Fade center (local)", Vector) = (0,0,.15,0)
        _FadeScale ("Fade axis scale", Vector) = (1,4,1,0)
        _FadeStart ("Inner radius", Float) = .12
        _FadeSize ("Wrist fade width (0 = off)", Float) = 0
        _NoiseScale ("Noise scale", Float) = 5000
        _NoiseStrength ("Noise strength", Float) = .5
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
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            sampler2D _CombinedFingerIndexHighlightMask;
            float4 _MainColor,_EdgeColor,_ThumbColor,_FingerColor_1,_FingerColor_2,_FingerColor_3,_FingerColor_4;
            float _EdgeHighlightPower, _FadeSize, _FadeStart, _NoiseScale, _NoiseStrength;
            float4 _FadeCenter, _FadeScale;
            float Grain(float2 p) {
                int2 cell = (int2)floor(p);
                uint4 row = uint4(cell.y,cell.y,cell.y+1,cell.y+1) ^ 1103515245u;
                uint4 col = uint4(cell.x,cell.x+1,cell.x,cell.x+1);
                uint4 h = (col + row) * row;
                float4 taps = ((h ^ (h >> 5)) * 668265261u >> 8) / 16777215.0;
                float2 f = smoothstep(0,1,frac(p));
                float2 signal = lerp(taps.xz,taps.yw,f.x);
                return lerp(signal.x,signal.y,f.y);
            }
            struct Out { float4 pos : SV_POSITION; float3 normal : TEXCOORD0; float3 view : TEXCOORD1; float2 uv : TEXCOORD2; float3 local : TEXCOORD3; };
            Out vert(appdata_base v) {
                Out o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.normal = UnityObjectToWorldNormal(v.normal);
                o.view = WorldSpaceViewDir(v.vertex);
                o.uv = v.texcoord.xy;o.local = v.vertex.xyz;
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
                if (_FadeSize<=0) return lerp(tint,_EdgeColor,edge);
                float3 axes = max(abs(_FadeScale.xyz),.000001)*lerp(-1,1,step(0,_FadeScale.xyz));
                float d = (distance(i.local/axes,_FadeCenter.xyz)-_FadeStart)/_FadeSize;
                if (_NoiseStrength!=0 && d>=-abs(_NoiseStrength) && d<=1+abs(_NoiseStrength)) {
                    float2 grid = i.uv*_NoiseScale;
                    float field = dot(float3(Grain(grid),Grain(grid*.5),Grain(grid*.25)),float3(.125,.25,.5));
                    d += _NoiseStrength*(field*2-1);
                }
                float4 surface = lerp(_MainColor,_EdgeColor,edge);
                float fade = 1-smoothstep(0,1,d);
                return float4(lerp(surface.rgb,ink.rgb*mask.y,weight),max(surface.a*fade,weight));
            }
            ENDCG
        }
    }
}
