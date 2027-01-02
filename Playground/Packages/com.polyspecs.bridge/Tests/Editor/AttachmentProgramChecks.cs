using System;
using System.Linq;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace PolySpecs.Checks.Editor
{
    public sealed class AttachmentProgramChecks
    {
        const string Header=@"Shader ""Validation/Resolve"" { SubShader { ZWrite Off Cull Off
            Pass { HLSLPROGRAM
            #include ""Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl""
            #include ""Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl""
            #pragma vertex Vert
            #pragma fragment Resolve
            FRAMEBUFFER_INPUT_FLOAT(3);
";
        const string End="\nENDHLSL } } }";
        static string Read(string body)=>Header+@"float4 Resolve(Varyings pin) : SV_Target {
              half4 p = LOAD_FRAMEBUFFER_INPUT(3,pin.positionCS.xy);
              return "+body+"; }"+End;
        static JArray Compile(string text)=>PolySpecs.Editor.AttachmentProgram.Compile(text);

        [Test] public void MixedSwizzlesBroadcastsAndConstantsAreAffine()
        {
            var p=Compile(Read("half4(lerp(p.gb, p.br, 0.25), 1-p.x, p.w / 2)"));
            Assert.AreEqual(3,(int)p[0]["fetch"]);
            Assert.IsNull(p[0]["input"]);
            var matrix=p[0]["outputs"][0].Values<float>().ToArray();
            CollectionAssert.AreEqual(new[]{0f,.75f,.25f,0,0, .25f,0,.75f,0,0, -1,0,0,0,1, 0,0,0,.5f,0},matrix);
        }

        [Test] public void SparseOutputsKeepTheirSemanticsIndependentOfAssignmentOrder()
        {
            var p=Compile(Header+@"
            struct Channels { float4 light : SV_Target2; float4 inverted : SV_Target0; };
            Channels Resolve(Varyings v) {
                Channels result;
                float4 shade=LOAD_FRAMEBUFFER_INPUT(3,v.positionCS.xy);
                const half luma=dot(shade.rgb,half3(.25,.5,.25));
                result.inverted=mad(shade,-1,1);
                result.light=float4(luma.xxx,shade.a);return result;
            }"+End);
            var targets=p[0]["outputs"];
            Assert.AreEqual(JTokenType.Null,targets[1].Type);
            Assert.AreEqual(3,targets.Count());
            Assert.AreEqual(-1f,(float)targets[0][12]);
            Assert.AreEqual(1f,(float)targets[0][19]);
            CollectionAssert.AreEqual(new[]{.25f,.5f,.25f,0,0},targets[2].Values<float>().Take(5));
            Assert.AreEqual(1f,(float)targets[2][18]);
        }

        [Test] public void ScalarSwizzlesCanSupplyTheWholeOutput()
        {
            var matrix=Compile(Read("p.xyz.g"))[0]["outputs"][0].Values<float>().ToArray();
            CollectionAssert.AreEqual(new[]{1,6,11,16},Enumerable.Range(0,20).Where(i=>matrix[i]==1));
        }

        [TestCase("p * p", TestName=nameof(RejectsUnsupportedDataFlow)+"(PixelProduct)")]
        [TestCase("p / p.w", TestName=nameof(RejectsUnsupportedDataFlow)+"(VaryingDivisor)")]
        [TestCase("p / 0", TestName=nameof(RejectsUnsupportedDataFlow)+"(ZeroDivisor)")]
        [TestCase("p.gb", TestName=nameof(RejectsUnsupportedDataFlow)+"(VectorWidth)")]
        [TestCase("p.xyz.a", TestName=nameof(RejectsUnsupportedDataFlow)+"(InvalidSwizzle)")]
        [TestCase("clip(p)", TestName=nameof(RejectsUnsupportedDataFlow)+"(ClipInstruction)")]
        [TestCase("float4(p,1)", TestName=nameof(RejectsUnsupportedDataFlow)+"(TooManyComponents)")]
        [TestCase("p + _Time.w", TestName=nameof(RejectsUnsupportedDataFlow)+"(TimeDependency)")]
        [TestCase("p * 1e99", TestName=nameof(RejectsUnsupportedDataFlow)+"(Overflow)")]
        [TestCase("LOAD_FRAMEBUFFER_INPUT(1,pin.positionCS.xy)", TestName=nameof(RejectsUnsupportedDataFlow)+"(OtherAttachment)")]
        [TestCase("LOAD_FRAMEBUFFER_INPUT(3,pin.positionCS.xy+1)", TestName=nameof(RejectsUnsupportedDataFlow)+"(PixelOffset)")]
        public void RejectsUnsupportedDataFlow(string expr)
        {
            Assert.Throws<NotSupportedException>(()=>Compile(Read(expr)));
        }

        [TestCase("ZWrite Off","ZWrite On", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(DepthWrite)")]
        [TestCase("Cull Off","Blend SrcAlpha OneMinusSrcAlpha Cull Off", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(Blend)")]
        [TestCase("#pragma vertex Vert","#pragma vertex Offset", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(VertexEntry)")]
        [TestCase("SV_Target","SV_Target8", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(TargetIndex)")]
        [TestCase("pin.positionCS.xy","pin.texcoord.xy", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(TextureCoordinates)")]
        [TestCase("#pragma fragment Resolve","#define F 1\n#pragma fragment Resolve", TestName=nameof(RejectsIncompatibleStatesAndVariants)+"(Preprocessor)")]
        public void RejectsIncompatibleStatesAndVariants(string before,string after)
        {
            Assert.Throws<NotSupportedException>(()=>Compile(Read("p").Replace(before,after)));
        }

        const string Live=@"Shader ""PolySpecs/ColorStudy""
{
    Properties
    {
        _Exposure(""Exposure"", Range(0, 3)) = 1
        _Mix(""Strength"", Float) = 0.5
        _Lift(""Lift"", Vector) = (0,0,0,0)
        _Tone(""Tone"", Color) = (1,1,1,1)
    }
    SubShader
    {
        Tags { ""RenderPipeline"" = ""UniversalPipeline"" }
        Pass
        {
            ZWrite Off ZTest Always Cull Off Blend Off
            HLSLPROGRAM
            #include ""Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl""
            #include ""Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl""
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
}";
        [Test] public void ScreenPassLinksOnlyMaterialInputsAndProducesAnOrderedProgram()
        {
            var result=PolySpecs.Editor.AttachmentProgram.Color(Live);
            Assert.AreEqual("_BlitTexture",(string)result["input"]);
            Assert.IsTrue((bool)result["bilinear"]);
            CollectionAssert.AreEqual(new[]{"_Tone","_Exposure","_Lift","_Mix"},
                result["parameters"].Select(v=>(string)v["name"]));
            Assert.AreEqual(20,result["outputs"][0].Count());
            int slot=0;
            foreach(var instruction in result["ops"]){
                foreach(var arg in instruction.Skip(1).OfType<JArray>()){
                    Assert.AreEqual(1,arg.Count);
                    Assert.IsTrue((int)arg[0]>=0&&(int)arg[0]<slot);
                }
                slot++;
            }
            Assert.IsTrue(slot>0&&slot<64);
            Assert.IsNull(Compile(Live));
        }

        [Test] public void DynamicCoefficientsCanBeSharedAcrossSeparateOutputs()
        {
            var source=Header+@"float exposure;
                struct Out { half4 a : SV_Target0; half4 b : SV_Target2; };
                Out Resolve(Varyings pin) {
                    half4 c = LOAD_FRAMEBUFFER_INPUT(3,pin.positionCS.xy);
                    Out result;
                    result.a = c*exposure;
                    result.b = 1-c.bgra*exposure;
                    return result;
                }"+End;
            var pass=Compile(source)[0];
            Assert.AreEqual(3,(int)pass["fetch"]);
            Assert.AreEqual("exposure",(string)pass["parameters"][0]["name"]);
            Assert.AreEqual(3,pass["outputs"].Count());
            Assert.AreEqual(Newtonsoft.Json.Linq.JTokenType.Null,pass["outputs"][1].Type);
            Assert.AreEqual(1,pass["ops"].Count(row=>(string)row[0]=="u"));
        }

        [TestCase("ZTest Always","ZTest LEqual", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(DepthCondition)")]
        [TestCase("ZTest Always","", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(DefaultDepth)")]
        [TestCase("sampler_LinearClamp","my_sampler", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(CustomSampler)")]
        [TestCase("float _Mix;","float _Mix; float _Mix;", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(DuplicateUniform)")]
        [TestCase("CBUFFER_START(UnityPerMaterial)","CBUFFER_START(NativeGlobals)", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(ForeignBuffer)")]
        [TestCase("saturate(_Mix)","saturate(source.r)", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(SampleDependentMix)")]
        [TestCase("_Tone.rgb * _Exposure","source.rgb * _Exposure", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(SampleProduct)")]
        [TestCase("_Tone.rgb * _Exposure","_Tone.rgb / 0", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(ZeroDivisor)")]
        [TestCase(" * _Tone.a"," * _Time.z", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(TimeDependency)")]
        [TestCase("v.texcoord)","v.texcoord + _Lift.xy)", TestName=nameof(NonAffineAndUnprovenCasesLeaveTheParametricPath)+"(TextureOffset)")]
        public void NonAffineAndUnprovenCasesLeaveTheParametricPath(string before,string after)
        {
            Assert.IsTrue(Live.Contains(before));
            Assert.IsNull(PolySpecs.Editor.AttachmentProgram.Color(Live.Replace(before,after)));
        }

        [TestCase("ZWrite Off")]
        [TestCase("Cull Off")]
        [TestCase("ZWrite Off Cull Off")]
        public void RequiredOverridesMustApplyToEachPass(string second)
        {
            var text=Read("p");
            var shader=text.Substring(0,text.IndexOf("ZWrite",StringComparison.Ordinal));
            var pass=text.Substring(text.IndexOf("Pass",StringComparison.Ordinal));
            pass=pass.Substring(0,pass.Length-4);
            var pair=shader+pass.Replace("HLSLPROGRAM","ZWrite Off Cull Off HLSLPROGRAM")+
                pass.Replace("HLSLPROGRAM",second+" HLSLPROGRAM")+" } }";
            if(second=="ZWrite Off Cull Off")Assert.AreEqual(2,Compile(pair).Count);
            else Assert.Throws<NotSupportedException>(()=>Compile(pair));
        }

        [Test] public void InheritedPassStateAndQuotedNamesHaveIndependentScopes()
        {
            var text=Live.Replace("Exposure\",","ZWrite On } SubShader {\",")
                .Replace("ZWrite Off ZTest Always Cull Off Blend Off","Name \"Cull Back\" Blend Off")
                .Replace("Tags {","ZWrite Off ZTest Always Cull Off Tags {");
            Assert.NotNull(PolySpecs.Editor.AttachmentProgram.Color(text));
        }

        [TestCase("ZWrite Off")]
        [TestCase("ZTest Always")]
        [TestCase("Cull Off")]
        public void QuotedTextCannotEnableAPass(string command)
        {
            var text=Live.Replace(command,"").Replace("Exposure\",",command+"\",");
            Assert.IsNull(PolySpecs.Editor.AttachmentProgram.Color(text));
        }

        const string CameraImage=@"Shader ""PolySpecs/ImageEffect"" {
          Properties {
            [HideInInspector] _MainTex (""Source"", 2D) = ""white"" {}
            _Tint (""Tint"", Color) = (1,1,1,1)
            _Amount (""Amount"", Range(0,1)) = 0.2
          }
          SubShader {
            Cull Off ZWrite Off ZTest Always
            Pass {
              CGPROGRAM
              #pragma vertex vert_img
              #pragma fragment grade
              #include ""UnityCG.cginc""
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
        }";
        [TestCase("CGPROGRAM","ENDCG")]
        [TestCase("HLSLPROGRAM","ENDHLSL")]
        public void LegacyImageEffectInheritsSourceSampling(string begin,string end)
        {
            var source=CameraImage.Replace("CGPROGRAM",begin).Replace("ENDCG",end);
            var p=PolySpecs.Editor.AttachmentProgram.Color(source);
            Assert.NotNull(p);
            Assert.AreEqual("_MainTex",(string)p["input"]);
            Assert.IsNull(p["bilinear"]);
            Assert.AreEqual(2,p["parameters"].Count());
            Assert.AreEqual(1,p["outputs"].Count());
            Assert.AreEqual(20,p["outputs"][0].Count());
            Assert.IsNull(Compile(source));
        }
        [TestCase("vert_img","vert", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(CustomVertex)")]
        [TestCase("i.uv","i.uv.yy", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(SwizzledCoordinates)")]
        [TestCase("UnityCG.cginc","Local.cginc", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(CustomInclude)")]
        [TestCase("uniform sampler2D _MainTex;","", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(MissingSource)")]
        [TestCase("sampler2D","sampler3D", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(VolumeSampler)")]
        [TestCase("_MainTex","_Control", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(DifferentSource)")]
        [TestCase("tex2D(_MainTex,screen)","tex2Dlod(_MainTex,screen)", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(ExplicitLevel)")]
        [TestCase("tex2D(_MainTex,screen)","tex2D(_MainTex,screen*_Amount)", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(TextureScale)")]
        [TestCase("Cull Off","Cull Front", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(CullFront)")]
        [TestCase("ENDCG","ENDHLSL", TestName=nameof(NonstandardImageEffectsUseTheMaterialProbe)+"(WrongTerminator)")]
        public void NonstandardImageEffectsUseTheMaterialProbe(string from,string to)
        {
            Assert.IsTrue(CameraImage.Contains(from));
            Assert.IsNull(PolySpecs.Editor.AttachmentProgram.Color(CameraImage.Replace(from,to)));
        }

        [Test] public void OtherMaterialsKeepTheirNormalCompilationPath()
        {
            Assert.IsNull(Compile("// SV_Target2\nShader \"Blue\" { }"));
            Assert.IsNull(Compile("float4 F() : SV_Target0 {return 1;}"));
        }
    }
}
