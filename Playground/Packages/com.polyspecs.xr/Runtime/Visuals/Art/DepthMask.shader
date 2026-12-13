Shader "PolySpecs/Depth Mask" {
    SubShader {
        Tags { "Queue"="Geometry" "RenderType"="Opaque" }
        Pass { ColorMask 0 ZWrite On ZTest LEqual }
    }
}
