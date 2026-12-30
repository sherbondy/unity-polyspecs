#if UNITY_6000_7_OR_NEWER
using System;
using System.Linq;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class FilterProgramChecks
    {
        [Test]
        public void RegisteringAManagedFilterKeepsNativePanelBindings()
        {
            var c=new ScriptCompiler(new BuildReport());
            c.CaptureTypes(()=>{
                c.Register(typeof(UnityEngine.UIElements.FilterFunctionDefinition));
                Assert.IsTrue(c.Compiles(typeof(UnityEngine.UIElements.FilterFunctionDefinition)));
                Assert.IsFalse(c.Compiles(typeof(UnityEngine.UIElements.VisualElement)));
                Assert.IsFalse(c.Compiles(typeof(UnityEngine.UIElements.Painter2D)));
                Assert.IsFalse(c.Compiles(typeof(UnityEngine.UIElements.PanelSettings)));
            });
        }

        const string Pass=@"Pass { CGPROGRAM
#pragma vertex Quad
#pragma fragment Pixel
#pragma multi_compile _ _UIE_OUTPUT_LINEAR
#include ""UnityCG.cginc""
#include ""UnityUIEFilter.cginc""
struct IO { float4 position:SV_POSITION; float2 st:TEXCOORD0; nointerpolation uint region:TEXCOORD1; };
sampler2D _MainTex;
float4 _MainTex_TexelSize;
half _Tilt;
float4 _Wash;
IO Quad(FilterVertexInput q) {
    IO dest;
    dest.position=UnityObjectToClipPos(q.vertex);
    dest.st=q.uv;
    dest.region=GetFilterRectIndex(q);
    return dest;
}
static const float2x2 turn=float2x2(0,-1,1,0);
half4 Pixel(IO input) : SV_Target {
    float2 stepUV=mul(turn,_MainTex_TexelSize.xy);
    float4 rect=GetFilterUVRect(input.region);
    float2 coord=UIEClampToFilterSource(input.st+stepUV*_Tilt,_MainTex_TexelSize);
    float4 pixel=tex2D(_MainTex,coord);
    float shade=dot(_Wash.rgb,pixel.rgb);
    float edge=max(fwidth(shade),0.00001);
    float3 result=lerp(pixel.rgb,_Wash.rgb,smoothstep(0.15,0.15+edge,shade));
    #if _UIE_OUTPUT_LINEAR
    result = GammaToLinearSpace(result);
    #endif
    return float4(result*rect.z,pixel.a);
}
ENDCG }";
        const string Source="Shader \"Filter/Example\" { SubShader { "+Pass+" } }";

        [Test]
        public void FragmentInputsAreBoundByIndexAndCoordinatesStayTyped()
        {
            var code=PanelShader.ReadFilter(Source,0);
            CollectionAssert.AreEqual(new[]{"_Tilt","_Wash"},code.inputs.Select(x=>x.name));
            CollectionAssert.AreEqual(new[]{1,4},code.inputs.Select(x=>x.width));
            foreach(string part in new[]{"baseTexture.sample(","dFdx(","dFdy(","fxRegionInput","fxTexelInput","fxBind1Input","result = "})
                StringAssert.Contains(part,code.body);
            foreach(string part in new[]{"_Tilt","_Wash","input.st","GammaToLinearSpace","#","_MainTex"})
                StringAssert.DoesNotContain(part,code.body);
        }

        [Test]
        public void PassSelectionAndMatrixOrderAreIndependent()
        {
            var second=Pass.Replace("mul(turn,_MainTex_TexelSize.xy)","mul(_MainTex_TexelSize.xy,turn)")
                .Replace("_Tilt","_Offset").Replace("CGPROGRAM","HLSLPROGRAM").Replace("ENDCG","ENDHLSL");
            string both="Shader \"Filter/Pair\" { SubShader { "+Pass+second+" } }";
            var a=PanelShader.ReadFilter(both,0);
            var b=PanelShader.ReadFilter(both,1);
            Assert.AreEqual("_Offset",b.inputs.First().name);
            Assert.AreNotEqual(a.body,b.body);
            Assert.Throws<NotSupportedException>(()=>PanelShader.ReadFilter(both,2));
        }

        [TestCase("q.uv;","q.uv*2;", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(MultipliedUv)")]
        [TestCase("tex2D(_MainTex","tex2D(_Other", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(UnknownTexture)")]
        [TestCase("float4 _Wash","Texture2D _Wash", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(TextureInsteadOfFloat)")]
        [TestCase("input.st+stepUV","input.invalid+stepUV", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(UnknownVarying)")]
        [TestCase("mul(turn,_MainTex_TexelSize.xy)","mul(turn,_MainTex_TexelSize.xyz)", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(ExtraTexelDimension)")]
        [TestCase("UnityCG.cginc","Custom.cginc", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(CustomInclude)")]
        [TestCase("return float4","arbitraryCode(); return float4", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(ArbitraryCall)")]
        [TestCase("ENDCG","float4 Other(){return 0;} ENDCG", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(ExtraFunction)")]
        [TestCase("_UIE_OUTPUT_LINEAR","MY_CUSTOM_VARIANT", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(UnknownVariant)")]
        [TestCase("#endif","#else\nclip(foo);\n#endif", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(ConditionalClip)")]
        [TestCase("return float4","if(_Tilt>0.0) return float4", TestName = nameof(UnsupportedFilterFeaturesAreDiagnosed) + "(ConditionalReturn)")]
        public void UnsupportedFilterFeaturesAreDiagnosed(string before,string after)
        {
            Assert.Throws<NotSupportedException>(()=>PanelShader.ReadFilter(Source.Replace(before,after),0));
        }
    }
}
#endif
