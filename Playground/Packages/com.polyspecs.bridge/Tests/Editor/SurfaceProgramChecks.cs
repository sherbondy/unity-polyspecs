using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class SurfaceProgramChecks
    {
        const string ShaderText=@"Shader ""Tests/PrintedFabric"" {
    SubShader {
        Tags { ""RenderType""=""Transparent"" }
        Blend SrcAlpha OneMinusSrcAlpha
        Cull Off
        ZWrite Off
        Pass {
            HLSLPROGRAM
            #include ""Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl""
            #pragma vertex Draw
            #pragma fragment Paint
            struct Source {
                float4 p : POSITION;
                float2 uv : TEXCOORD0;
                float3 weight : TEXCOORD1;
                half4 color : COLOR0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };
            struct Data {
                float4 screen : SV_POSITION;
                float2 coords : TEXCOORD0;
                half4 tint : COLOR;
                float weight : TEXCOORD1;
                UNITY_VERTEX_OUTPUT_STEREO
            };
            TEXTURE2D(_Pattern);
            SAMPLER(sampler_Pattern);
            CBUFFER_START(UnityPerMaterial)
                float4 _Pattern_ST;
                float4 _Ink;
                float _Gain;
            CBUFFER_END
            float _Pressure;
            Data Draw(Source v) {
                Data o;
                UNITY_SETUP_INSTANCE_ID(v);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o);
                o.screen = TransformObjectToHClip(v.p.xyz);
                o.coords = TRANSFORM_TEX(v.uv, _Pattern);
                o.tint = v.color * _Ink;
                o.weight = v.weight.x;
                return o;
            }
            half4 Paint(Data i) : SV_Target {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);
                half4 c = SAMPLE_TEXTURE2D(_Pattern,sampler_Pattern,i.coords);
                c *= i.tint;
                if (i.weight > 0) c.a *= saturate(_Pressure * _Gain * i.weight);
                clip(c.a - 0.1);
                return c;
            }
            ENDHLSL
        }
    }
}";

        static PanelShader Compile(string source,ColorSpace space=ColorSpace.Linear)
        {
            var graph=PanelShader.ReadSurface("fabric",source,space,new Dictionary<string,string>{
                ["_Pattern"]="texture",["_Ink"]="color",["_Gain"]="value"
            });
            graph.Finish(null);
            return graph;
        }

        const string Direct=@"Shader ""Tests/Direct"" {
    SubShader {
        Pass {
            ZTest Always ZWrite Off Cull Off
            Blend SrcAlpha OneMinusSrcAlpha
            CGPROGRAM
            #include ""UnityCG.cginc""
            #pragma vertex Draw
            #pragma fragment Paint
            fixed4 _Ink;
            float4 Draw(float4 p : POSITION) : SV_POSITION { return UnityObjectToClipPos(p); }
            fixed4 Paint() : SV_Target { return _Ink; }
            ENDCG
        }
    }
}";

        [TestCase("UnityObjectToClipPos(p)")]
        [TestCase("mul(UNITY_MATRIX_MVP,p)")]
        [TestCase("UnityObjectToClipPos(p.xyz * 0.9)", TestName=nameof(ReturnsClipPositionAndShadesWithoutVaryings)+"(Scaled)")]
        public void ReturnsClipPositionAndShadesWithoutVaryings(string transform)
        {
            var graph=Compile(Direct.Replace("UnityObjectToClipPos(p)",transform));
            Assert.IsTrue(graph.transparent&&graph.mesh);
            Assert.AreEqual(0,graph.face);
            Assert.AreEqual(2,graph.zwrite);
            Assert.AreEqual(8,graph.ztest);
            StringAssert.Contains("system.getSurfacePositionObjectSpace()",graph.Vertex);
            StringAssert.Contains("psLinear(",graph.Pixel);
            Assert.IsTrue(graph.Describe()["parameters"].Any(p=>(string)p[1]=="_Ink"));
        }

        [Test]
        public void StructInputCanReturnOnlyPosition()
        {
            var graph=Compile(Direct.Replace("float4 Draw(float4 p : POSITION)",
                    "struct In { float3 xyz : POSITION; }; float4 Draw(in In data)")
                .Replace("ToClipPos(p)","ToClipPos(data.xyz)").Replace("Paint()","Paint(void)"));
            StringAssert.Contains("system.getMatrixWorld()",graph.Vertex);
        }

        static string SemanticProgram()=>ShaderText
            .Replace("Data Draw(Source v)","Data Draw(in float4 p : POSITION0, half4 color : COLOR0, float2 uv : TEXCOORD, float3 weight : TEXCOORD1)")
            .Replace("UNITY_SETUP_INSTANCE_ID(v);","")
            .Replace("v.p.xyz","p.xyz").Replace("v.uv","uv").Replace("v.color","color").Replace("v.weight","weight")
            .Replace("Paint(Data i)","Paint(half4 ink : COLOR0, float amount : TEXCOORD1, in float2 st : TEXCOORD)")
            .Replace("UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);","")
            .Replace("i.coords","st").Replace("i.tint","ink").Replace("i.weight","amount");

        [Test]
        public void ConnectsDirectFieldsBySemanticAcrossDifferentParameterOrders()
        {
            var graph=Compile(SemanticProgram());
            Assert.IsTrue(graph.colors);
            StringAssert.Contains("system.getSurfaceUVCoord1()",graph.Vertex);
            foreach(string word in new[]{"psReceive0","psReceive1","psReceive2"})
                StringAssert.Contains(word,graph.Pixel);
        }

        [TestCase("POSITION0","NORMAL", TestName=nameof(RejectsMismatchedParameters)+"(MissingPosition)")]
        [TestCase("weight : TEXCOORD1)","weight : TEXCOORD)", TestName=nameof(RejectsMismatchedParameters)+"(DuplicateUV)")]
        [TestCase("in float2 st","in float3 st", TestName=nameof(RejectsMismatchedParameters)+"(MissingComponent)")]
        [TestCase("ink : COLOR0","ink : COLOR1", TestName=nameof(RejectsMismatchedParameters)+"(MissingVarying)")]
        [TestCase("in float2 st : TEXCOORD","float4 st : SV_POSITION", TestName=nameof(RejectsMismatchedParameters)+"(ScreenCoordinates)")]
        [TestCase("amount : TEXCOORD1","ink : TEXCOORD1", TestName=nameof(RejectsMismatchedParameters)+"(DuplicateName)")]
        public void RejectsMismatchedParameters(string before,string after)
        {
            string source=SemanticProgram();
            StringAssert.Contains(before,source);
            Assert.Throws<NotSupportedException>(()=>Compile(source.Replace(before,after)));
        }

        [Test]
        public void RejectsInvalidDirectOutputs()
        {
            foreach(var text in new[]{
                Direct.Replace("SV_POSITION","COLOR"),
                Direct.Replace("return UnityObjectToClipPos(p);","return p;"),
                Direct.Replace("UnityObjectToClipPos(p)","mul(UNITY_MATRIX_MVP,p.xyz)"),
                Direct.Replace("float4 Draw","float3 Draw"),
                Direct.Replace("p : POSITION","p : NORMAL"),
                Direct.Replace("Paint()","Paint(float4 uv : TEXCOORD0)")})
                Assert.Throws<NotSupportedException>(()=>Compile(text));
        }

        [Test]
        public void SharesMaterialParametersAndInterpolatesBetweenStages()
        {
            var graph=Compile(ShaderText);
            Assert.IsTrue(graph.transparent&&graph.colors&&graph.mesh);
            Assert.AreEqual(0,graph.face);
            Assert.AreEqual(2,graph.zwrite);
            Assert.AreEqual(4,graph.ztest);
            StringAssert.Contains("system.getSurfaceUVCoord1()",graph.Vertex);
            StringAssert.Contains("system.getSurfaceColor()",graph.Vertex);
            StringAssert.Contains("psLinear(",graph.Vertex);
            StringAssert.Contains("psReceive2",graph.Pixel);
            StringAssert.Contains("discard",graph.Pixel);
            var parameters=((JArray)graph.Describe()["parameters"]).Cast<JArray>().ToArray();
            CollectionAssert.AreEquivalent(new[]{"_Pattern_ST","_Pattern","_Ink","_Gain","_Pressure"},
                parameters.Select(p=>(string)p[1]));
            Assert.AreEqual(1,(int)parameters.Single(p=>(string)p[1]=="_Pressure")[7]);
        }
        [Test]
        public void SupportsCgTextureSamplingAndPositionInput()
        {
            string program=ShaderText.Replace("HLSLPROGRAM","CGPROGRAM").Replace("ENDHLSL","ENDCG")
                .Replace("Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl","UnityCG.cginc")
                .Replace("TEXTURE2D(_Pattern);","sampler2D _Pattern;")
                .Replace("SAMPLER(sampler_Pattern);","").Replace("CBUFFER_START(UnityPerMaterial)","")
                .Replace("CBUFFER_END","").Replace("SAMPLE_TEXTURE2D(_Pattern,sampler_Pattern,","tex2D(_Pattern,")
                .Replace("TransformObjectToHClip(v.p.xyz)","mul(UNITY_MATRIX_MVP,v.p)")
                .Replace("half4","fixed4").Replace("o.coords = TRANSFORM_TEX(v.uv, _Pattern);",
                    "o.coords = TRANSFORM_TEX(v.uv, _Pattern) + _Time.y * 0.25;");
            var graph=Compile(program,ColorSpace.Gamma);
            StringAssert.DoesNotContain("psLinear(",graph.Vertex);
            StringAssert.Contains(".sample(",graph.Pixel);
            Assert.IsTrue(graph.Describe()["parameters"].Any(p=>(string)p[2]=="time"));
        }

        [TestCase("mul(unity_ObjectToWorld,v.p).xyz")]
        [TestCase("TransformObjectToWorld(v.p.xyz)")]
        public void VertexFieldsCarryTypedWorldData(string expression)
        {
            string program=ShaderText.Replace("float weight : TEXCOORD1;",
                    "float weight : TEXCOORD1; float3 centre : TEXCOORD2;")
                .Replace("o.coords = TRANSFORM_TEX(v.uv, _Pattern);",
                    "o.centre = "+expression+"; o.coords = o.centre.xz;")
                .Replace("c *= i.tint;",@"float2 footprint = fwidth(i.coords);
                    float d = length(_WorldSpaceCameraPos - i.centre);
                    c *= i.tint * saturate(d * footprint.x);");
            var shader=Compile(program);
            StringAssert.Contains("psTurn(",shader.Vertex);
            StringAssert.Contains("dFdx",shader.Pixel);
            StringAssert.Contains("dFdy",shader.Pixel);
            foreach(string k in new[]{"cameraPosition","position","rotation","scale"})
                Assert.AreEqual(1,shader.Describe()["parameters"].Count(p=>(string)p[2]==k),k);
            Assert.Throws<NotSupportedException>(()=>Compile(program.Replace("o.centre.xz","o.centre.wz")));
            Assert.Throws<NotSupportedException>(()=>Compile(program.Replace("o.centre =","o.coords=o.centre.xy; o.centre =")));
        }

        [Test]
        public void ObjectAndWorldConversionsDistinguishDirectionsAndNormals()
        {
            var graph=Compile(ShaderText.Replace("float3 weight : TEXCOORD1;","float3 weight : NORMAL;")
                .Replace("o.weight = v.weight.x;",
                @"float3 n = TransformObjectToWorldNormal(v.weight, false);
                  float3 d = TransformObjectToWorldDir(v.weight);
                  float4 h = mul(unity_WorldToObject, float4(n,0));
                  float3 p = TransformWorldToObject(GetCameraPositionWS());
                  o.weight = dot(n,d) + length(h.xyz - p);"));
            StringAssert.Contains("normalize(",graph.Vertex);
            StringAssert.Contains("psTurn(",graph.Vertex);
            StringAssert.Contains(".w)",graph.Vertex);
        }

        [Test]
        public void ScreenTextureDeclarationsDoNotImplyTwoDimensionalSampling()
        {
            var declared=ShaderText.Replace("half4 Paint(","UNITY_DECLARE_SCREENSPACE_TEXTURE(_Display); half4 Paint(");
            var shader=Compile(declared);
            Assert.IsFalse(shader.Describe()["parameters"].Any(p=>(string)p[1]=="_Display"));
            Assert.Throws<NotSupportedException>(()=>Compile(declared.Replace("c *= i.tint;","c *= tex2D(_Display,i.coords);")));
        }

        [TestCase("mul(unity_ObjectToWorld,v.p.xyz)")]
        [TestCase("mul(unity_WorldToObject,v.p.xyz)")]
        [TestCase("mul(UNITY_MATRIX_VP,v.p)")]
        [TestCase("TransformObjectToWorldDir(v.p.xyz,v.p.x)")]
        public void RejectsUnrepresentableSpaceConversions(string expression)
        {
            Assert.Throws<NotSupportedException>(()=>Compile(ShaderText.Replace("v.weight.x;",expression+".x;")));
        }

        [TestCase("v.weight.x","v.weight.z", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(MissingChannel)")]
        [TestCase("o.weight = v.weight.x;","", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(UninitializedOutput)")]
        [TestCase("o.tint =","if (v.uv.x > 0) o.tint =", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(ConditionalOutput)")]
        [TestCase("v.color * _Ink","v.color * _Missing", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(UnknownUniform)")]
        [TestCase("i.coords);","i.screen.xy);", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(ScreenInput)")]
        [TestCase("sampler_Pattern,i.coords","otherSampler,i.coords", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(OtherSampler)")]
        [TestCase("#pragma vertex Draw","#pragma multi_compile_fog\n#pragma vertex Draw", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(FogVariant)")]
        [TestCase("Pass {","Pass { } Pass {", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(ExtraPass)")]
        [TestCase("Cull Off","Cull [_Mode]", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(MaterialCull)")]
        [TestCase("ZWrite Off","Stencil { Ref 1 Pass Replace }", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(Stencil)")]
        [TestCase("SrcAlpha OneMinusSrcAlpha","OneMinusDstAlpha SrcAlpha", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(DestinationBlend)")]
        [TestCase("return c;","return c; c.a=0;", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(UnreachableCode)")]
        [TestCase("v.p.xyz);","v.p.xyz); float2 q = ddx(v.uv);", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(VertexDerivative)")]
        [TestCase("TransformObjectToHClip(v.p.xyz)","mul(UNITY_MATRIX_MVP,float4(v.p.xyz,0))", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(DirectionAsPosition)")]
        [TestCase("UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);","if (i.weight>0) UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i);", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(ConditionalSetup)")]
        [TestCase("Data o;","Data o; half4 o = 0;", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(RedeclaredOutput)")]
        [TestCase("half4 c =","half4 i = 0; half4 c =", TestName=nameof(RejectsUnsupportedOrAmbiguousPrograms)+"(RedeclaredInput)")]
        public void RejectsUnsupportedOrAmbiguousPrograms(string before,string after)
        {
            StringAssert.Contains(before,ShaderText);
            Assert.Throws<NotSupportedException>(()=>Compile(ShaderText.Replace(before,after)));
        }
    }
}
