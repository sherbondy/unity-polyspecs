using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class GraphLightingChecks
    {
        static JObject Gradient()=>new JObject{
            {"key0",new JObject{{"r",.3},{"g",.4},{"b",.9},{"a",.125}}},
            {"key1",new JObject{{"r",1},{"g",.7},{"b",.2},{"a",.875}}},
            {"key2",new JObject{{"r",0},{"g",0},{"b",0},{"a",0}}},
            {"m_Mode",1},{"m_NumColorKeys",2},{"m_NumAlphaKeys",2},
            {"ctime0",8192},{"ctime1",65535},{"atime0",0},{"atime1",49152}
        };

        [Test]
        public void NativeStopsUseSeparateColorAndOpacityTimelines()
        {
            var source=Gradient();
            var keys=PanelShader.GradientKeys(source);
            Assert.AreEqual(1,(int)keys["m_SerializableMode"]);
            var rgb=keys["m_SerializableColorKeys"];var alpha=keys["m_SerializableAlphaKeys"];
            Assert.AreEqual(2,rgb.Count());Assert.AreEqual(2,alpha.Count());
            Assert.AreEqual(.4,(double)rgb[0]["y"]);
            Assert.AreEqual(.125,(double)alpha[0]["x"]);
            Assert.AreEqual(.875,(double)alpha[1]["x"]);
            Assert.AreEqual(8192.0/65535,(double)rgb[0]["w"],1e-10);
            Assert.AreEqual(49152.0/65535,(double)alpha[1]["y"],1e-10);
            Assert.IsNull(source["m_SerializableColorKeys"]);
            Assert.AreSame(keys,PanelShader.GradientKeys(keys));
        }

        [TestCase("m_NumColorKeys",9)]
        [TestCase("m_NumAlphaKeys",0)]
        [TestCase("ctime1",50)]
        [TestCase("atime1",65536)]
        public void RejectBrokenGradients(string key,int value)
        {
            var ramp=Gradient();ramp[key]=value;
            Assert.Throws<NotSupportedException>(()=>PanelShader.GradientKeys(ramp));
        }

        [TestCase("Normal",true,34.493242f,2.2f)]
        [TestCase("Normal",false,5f,1f)]
        [TestCase("Low",true,4.59f,0f)]
        [TestCase("Low",false,2f,0f)]
        [TestCase("High",true,1f,0f)]
        public void DecodeUsesTheWorkingColorSpace(string mode,bool linear,float scale,float exponent)
        {
            var factors=AssetCompiler.DecodeMap(mode,linear);
            Assert.AreEqual(scale,factors.x);Assert.AreEqual(exponent,factors.y);
        }

        [TestCase(0f,0f,0f)]
        [TestCase(.0002f,.0003f,.0001f)]
        [TestCase(1.6f,3.2f,20f)]
        [TestCase(48f,9f,11f)]
        public void HighDynamicRangePixelsSurviveTheLensAtlas(float r,float g,float b)
        {
            var input=new Color(r,g,b);
            Color stored=AssetCompiler.EncodeIrradiance(input,48);
            Assert.Greater(stored.a,0);
            for(int i=0;i<3;i++)Assert.AreEqual(input[i],stored[i]*stored.a*48,stored.a*48/255);
        }

        [Test]
        public void FileBodyFollowsPortsAndSkipsPreviewCode()
        {
            const string file="#ifndef LIGHT_FILE\n#define LIGHT_FILE\n"+
                "void Shade_half(half3 c, out half3 x) { x=c; }\n"+
                "void Shade_float(in float3 value, out float3 shaded) {\n"+
                "#ifdef SHADERGRAPH_PREVIEW\nshaded=bad;\n#else\nshaded=value * 0.8;\n#endif\n}\n#endif";
            string regular=ShaderFunctions.Body(file,"Shade",1,new[]{3,-3},out var args);
            StringAssert.Contains("shaded=value",regular);StringAssert.DoesNotContain("bad",regular);
            CollectionAssert.AreEqual(new[]{"value","shaded"},args);
            string reduced=ShaderFunctions.Body(file,"Shade",2,new[]{3,-3},out var half);
            CollectionAssert.AreEqual(new[]{"c","x"},half);
            StringAssert.Contains("x=c",reduced);
        }

        [TestCase("void Shade_float(float4 x, out float3 y){ y=x.rgb; }",TestName=nameof(DoNotSubstituteIncompatibleFileCode)+"(InputWidth)")]
        [TestCase("void Shade_float(float3 x, float3 y){ y=x; }",TestName=nameof(DoNotSubstituteIncompatibleFileCode)+"(MissingOut)")]
        [TestCase("void Shade_float(float3 x, out float3 x){ x=x; }",TestName=nameof(DoNotSubstituteIncompatibleFileCode)+"(DuplicateName)")]
        [TestCase("#include \"data.hlsl\"\nvoid Shade_float(float3 x, out float3 y){ y=x; }",TestName=nameof(DoNotSubstituteIncompatibleFileCode)+"(Includes)")]
        [TestCase("#if LOCAL\nvoid Shade_float(float3 x, out float3 y){ y=x; }\n#endif",TestName=nameof(DoNotSubstituteIncompatibleFileCode)+"(Conditional)")]
        public void DoNotSubstituteIncompatibleFileCode(string file)
        {
            Assert.Throws<NotSupportedException>(()=>ShaderFunctions.Body(file,"Shade",0,new[]{3,-3},out _));
        }

        static PanelShader Spatial(string kind,int port,object[] slots,bool lit=true,bool atlas=true)
        {
            static object Link(string id)=>new{m_Id=id};
            object[] records={
                new{m_Type="GraphData",m_ObjectId="graph",m_Nodes=new[]{Link("read"),Link("output")},
                    m_Edges=new[]{new{m_OutputSlot=new{m_Node=Link("read"),m_SlotId=port},
                        m_InputSlot=new{m_Node=Link("output"),m_SlotId=0}}}},
                new{m_Type="UniversalTarget",m_ObjectId="target",m_ActiveSubTarget=Link("model")},
                new{m_Type=lit?"UniversalLitSubTarget":"UniversalUnlitSubTarget",m_ObjectId="model"},
                new{m_Type="BlockNode",m_ObjectId="output",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{Link("rgb")}},
                new{m_Type="ColorRGBMaterialSlot",m_ObjectId="rgb",m_Id=0},
                new{m_Type=kind,m_ObjectId="read",m_ApplyScaling=true,
                    m_Slots=Enumerable.Range(0,slots.Length).Select(i=>Link("s"+i)).ToArray()}
            };
            var text=string.Join("\n",records.Concat(slots).Select(r=>JsonConvert.SerializeObject(r)));
            var program=new PanelShader("sg0","memory",false,new StringReader(text),true);
            program.Finish(null,1,false,true,atlas);
            return program;
        }

        [TestCase(true)]
        [TestCase(false)]
        public void ExplicitAndStandardLightingUseOnePairOfMaps(bool lit)
        {
            var p=Spatial("BakedGINode",1,new object[]{
                new{m_Type="NormalMaterialSlot",m_ObjectId="s0",m_Id=0,m_Space=2},
                new{m_Type="UVMaterialSlot",m_ObjectId="s1",m_Id=3,m_Channel=1}},lit);
            Assert.IsTrue(p.indirect);
            StringAssert.Contains("system.getSurfaceUVCoord1()",p.Pixel);
            StringAssert.Contains("bakeSTInput.xy",p.Pixel);
            StringAssert.Contains("bakeDirInput.sample",p.Pixel);
            StringAssert.Contains("sky6Input",p.Pixel);
            Assert.AreEqual(1,p.inputs.Count(i=>i.key=="bakeTex"&&i.Sampler));
            Assert.AreEqual(1,p.inputs.Count(i=>i.key=="bakeDir"&&i.Sampler));
            Assert.AreEqual(p.inputs.Count,p.inputs.Select(i=>i.slot).Distinct().Count());
        }

        [TestCase("RectangleNode",3)]
        [TestCase("EllipseNode",4)]
        [TestCase("RoundedRectangleNode",4)]
        [TestCase("PolygonNode",4)]
        public void MaskEdgesFollowScreenPixels(string kind,int output)
        {
            var p=Spatial(kind,output,new object[]{
                new{m_Type="UVMaterialSlot",m_ObjectId="s0",m_Id=0,m_Channel=0},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="s1",m_Id=1,m_Value=6f},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="s2",m_Id=2,m_Value=.6f},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="s3",m_Id=3,m_Value=.4f}},false,false);
            StringAssert.Contains("dFdx",p.Pixel);
            StringAssert.Contains("dFdy",p.Pixel);
            StringAssert.DoesNotContain("bakeInfo",p.Pixel);
        }
    }
}
