using System;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class VertexProgramChecks
    {
        const string Input = @"
            struct Source { float4 position:POSITION; float2 uv:TEXCOORD; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct Output { float4 clip:SV_POSITION; float2 uv:TEXCOORD0; float4 tint:COLOR0; };
            float4 _Color;
            Output vs(Source i, uint vertex:SV_VertexID) {
                UNITY_SETUP_INSTANCE_ID(i);
                Output o;
                o.clip=UnityObjectToClipPos(i.position);
                o.uv=i.uv;
                o.tint=float4(vertex, unity_InstanceID, 0, 1);
                return o;
            }
        ";
        static string Convert(string declarations, string fragment, out string texture)
        {
            return VertexExpansion.Build(Input+declarations+"\nfloat4 ps(Output v):SV_Target { "+
                fragment+" }","vs","ps",out texture);
        }

        [Test] public void PreserveOnlyTheStreamsNamedByTheShader()
        {
            var code=Convert("","float2 uv=v.uv; return float4(uv, 0, 1)*_Color;",out var texture);
            Assert.IsNull(texture);
            StringAssert.Contains("_PolyStreamTEXCOORD0[vertex].xy",code);
            StringAssert.Contains("_PolyStreamPOSITION[vertex].xyzw",code);
            StringAssert.DoesNotContain("_PolyStreamNORMAL",code);
            StringAssert.Contains(".instanceID=instance;",code);
        }

        [Test] public void AcceptPairedTexturesOnlyAfterCheckingInterpolation()
        {
            var fixtures=new[]{
                ("sampler2D _Page;", "tex2D(_Page, v.uv)"),
                ("Texture2D _Page; SamplerState sampler_Page;", "_Page.Sample(sampler_Page,v.uv)"),
                ("TEXTURE2D(_Page); SAMPLER(sampler_Page);", "SAMPLE_TEXTURE2D(_Page,sampler_Page,v.uv)")
            };
            foreach(var pair in fixtures){
                var code=Convert(pair.Item1,"float4 ink=lerp(v.tint,_Color,0.5); return ink*"+pair.Item2+";",out var texture);
                Assert.AreEqual("_Page",texture);
                StringAssert.Contains("tex2D(",code);
            }
        }

        [Test] public void RejectResultsWhichWouldChangeDuringRasterization()
        {
            foreach(var result in new[]{
                "v.tint*v.tint", "dot(v.uv,v.uv)", "saturate(v.tint)", "v.clip",
                "_Color/v.uv.x", "lerp(_Color,v.tint,v.uv.x)", "tex2D(_Page,v.uv).bgra",
                "tex2D(_Page,v.uv)+_Color", "tex2D(_Page,v.uv)*tex2D(_Page,v.uv)",
                "_Page.Sample(sampler_Unrelated,v.uv)", "SAMPLE_TEXTURE2D(_Page,sampler_Unrelated,v.uv)"
            }){
                Assert.Throws<NotSupportedException>(()=>Convert("sampler2D _Page;",
                    "return "+result+";",out _),result);
            }
            Assert.Throws<NotSupportedException>(()=>Convert("", "return v.tint; clip(-1);",out _));
            Assert.Throws<NotSupportedException>(()=>Convert("", "float4 x=v.tint; x+=v.tint; return x;",out _));
            Assert.Throws<NotSupportedException>(()=>Convert("", "return unity_StereoEyeIndex;",out _));
        }

        [Test] public void InheritShaderLabCommandsWithoutLeakingAcrossSiblingPasses()
        {
            const string text=@"Shader ""PolySpecs/States"" { SubShader {
                Pass { HLSLPROGRAM float4 Blend; ENDHLSL ZWrite Off ZTest LEqual }
                Pass { Cull [_Side] ZTest GEqual CGPROGRAM float4 ZTest; ENDCG }
                Pass { ZTest Disabled ColorMask RG HLSLPROGRAM float4 ZWrite; ENDHLSL }
                Cull Front ZWrite On Blend SrcAlpha OneMinusSrcAlpha, One Zero
            }}";
            var states=KernelCompiler.TextureStates(text,true);
            Assert.AreEqual(3,states.Length);
            Assert.AreEqual(5,(int)states[0][0]);
            Assert.AreEqual(10,(int)states[0][1]);
            Assert.AreEqual(1,(int)states[0][2]);
            Assert.AreEqual(0,(int)states[0][3]);
            Assert.AreEqual(1,(int)states[0][7]);
            Assert.AreEqual(4,(int)states[0][8]);
            Assert.AreEqual(0,(int)states[0][9]);
            Assert.AreEqual("_Side",(string)states[1][7]);
            Assert.AreEqual(7,(int)states[1][8]);
            Assert.AreEqual(1,(int)states[1][9]);
            Assert.AreEqual(12,(int)states[2][6]);
            Assert.AreEqual(0,(int)states[2][8]);
            Assert.AreEqual(1,(int)states[2][9]);
            Assert.Throws<NotSupportedException>(()=>KernelCompiler.TextureStates(text.Replace("GEqual","20"),true));
            Assert.Throws<NotSupportedException>(()=>KernelCompiler.TextureStates(text.Replace("Cull Front","Cull 5"),true));
            Assert.Throws<NotSupportedException>(()=>KernelCompiler.TextureStates(text.Replace("ZTest LEqual","Stencil {}"),true));
        }
    }
}
