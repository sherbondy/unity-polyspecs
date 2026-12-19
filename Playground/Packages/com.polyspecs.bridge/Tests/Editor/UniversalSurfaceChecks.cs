using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class UniversalSurfaceChecks
    {
        // A synthetic material program independent of installed sample art.
        const string Source=@"Shader ""Example/Copper"" {
            SubShader { Tags { ""RenderPipeline"" = ""UniversalPipeline"" }
                Pass { Tags { ""LightMode"" = ""UniversalForwardOnly"" }
                HLSLPROGRAM
                #pragma vertex geometry
                #pragma fragment shade
                #include ""Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl""
                struct Mesh { float4 pos : POSITION; half3 n : NORMAL; float2 uv0 : TEXCOORD0; };
                struct Raster { float4 clip : SV_POSITION; float2 tex : TEXCOORD0;
                    float3 world : TEXCOORD1; half3 normal : TEXCOORD2; };
                Raster geometry(Mesh v) {
                    Raster r;
                    r.clip = TransformObjectToHClip(v.pos.xyz);
                    r.world = TransformObjectToWorld(v.pos.xyz);
                    r.normal = TransformObjectToWorldNormal(v.n);
                    r.tex = TRANSFORM_TEX(v.uv0, _BaseMap);
                    return r;
                }
                float4 shade(Raster i) : SV_Target0 {
                    SurfaceData material = (SurfaceData)0;
                    InputData incident = (InputData)0;
                    incident.positionWS = i.world;
                    incident.normalWS = NormalizeNormalPerPixel(i.normal);
                    incident.viewDirectionWS = GetWorldSpaceNormalizeViewDir(i.world);
                    float4 diffuse = _BaseColor * SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, i.tex);
                    material.albedo = diffuse.rgb;
                    material.metallic = _Metallic;
                    material.occlusion = 1.0h;
                    material.alpha = diffuse.a;
                    material.smoothness = _Smoothness;
                    return UniversalFragmentPBR(incident, material);
                }
                ENDHLSL }
            }
        }";

        static bool Read(string source)=>UniversalSurface.Read(source,"_BaseMap","_BaseColor","_Smoothness");

        [Test]
        public void RecognizeInputsRegardlessOfNamesWhitespaceAndComments()
        {
            Assert.IsTrue(Read(Source));
            Assert.IsTrue(Read(Source.Replace("shade(","other(").Replace("fragment shade","fragment other")
                .Replace("Raster r;","Raster r; // clip(i.tex);\n").Replace("Example/Copper","Example/Marble")));
            Assert.IsTrue(Read(Source.Replace("= _Metallic","= /* tint */ _Metallic")));
            var alternate=Source.Replace("_BaseMap","_MainTex").Replace("_Smoothness","_Glossiness").Replace("_BaseColor","_Color");
            Assert.IsTrue(UniversalSurface.Read(alternate,"_MainTex","_Color","_Glossiness"));
        }

        [TestCase("r.world =", "r.world = sin(v.pos.xyz); r.world =", TestName = "DeferExtraVertexWrites")]
        [TestCase("v.pos.xyz", "v.pos.xyz * 2", TestName = "DeferScaledPositions")]
        [TestCase("v.uv0,", "v.uv0.yx,", TestName = "DeferSwizzledUVs")]
        [TestCase("sampler_BaseMap", "sampler_Other", TestName = "DeferAlternateSampler")]
        [TestCase("material.albedo = diffuse.rgb;", "/* material.albedo = diffuse.rgb; */", TestName = "DeferMissingAlbedo")]
        [TestCase("_Metallic;", "1.0 - _Metallic;", TestName = "DeferInvertedMetallic")]
        [TestCase("_Smoothness;", "_Smoothness; material.emission = diffuse.rgb;", TestName = "DeferEmissiveSurface")]
        [TestCase("return UniversalFragmentPBR", "clip(i.tex.x); return UniversalFragmentPBR", TestName = "DeferAlphaClip")]
        [TestCase("UniversalForwardOnly", "UniversalGBuffer", TestName = "DeferGBuffer")]
        [TestCase("#pragma vertex", "#pragma geometry rewrite\n#pragma vertex", TestName = "DeferGeometryStage")]
        [TestCase("material.occlusion = 1.0h;", "material.occlusion = 0.1;", TestName = "DeferConstantOcclusion")]
        [TestCase("HLSLPROGRAM", "Blend SrcAlpha One HLSLPROGRAM", TestName = "DeferAdditiveBlend")]
        [TestCase("#pragma vertex", "#define _BaseColor _Alt\n#pragma vertex", TestName = "DeferMacroRedefinition")]
        [TestCase("Lighting.hlsl", "Unknown.hlsl", TestName = "DeferUnknownIncludes")]
        [TestCase("return UniversalFragmentPBR(incident, material);", "return diffuse;", TestName = "DeferUnlitReturn")]
        public void DeferOtherRenderingContracts(string before,string after)
        {
            string source=Source.Replace(before,after);
            Assert.AreNotEqual(Source,source);
            Assert.IsFalse(Read(source));
        }
    }
}
