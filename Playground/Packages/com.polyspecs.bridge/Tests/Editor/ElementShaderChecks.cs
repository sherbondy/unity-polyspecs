using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class ElementShaderChecks
    {
        static PanelShader Make(bool automatic,string solid=null,bool text=false,bool linear=false)
        {
            static object At(string id)=>new{m_Id=id};
            static object Connect(string from,int port,string to,int slot)=>new{
                m_OutputSlot=new{m_Node=At(from),m_SlotId=port},
                m_InputSlot=new{m_Node=At(to),m_SlotId=slot}};
            var edges=new System.Collections.Generic.List<object>{
                Connect("mode",5,"rgb",0),Connect("mode",6,"alpha",0)};
            if(solid!=null)edges.Add(Connect("paint",0,"mode",0));
            if(text)edges.Add(Connect("paint",0,"mode",2));
            object[] chunks={
                new{m_Type="GraphData",m_ObjectId="root",m_Edges=edges,
                    m_Nodes=new[]{At("mode"),At("rgb"),At("alpha"),At("paint")}},
                new{m_Type="UniversalUISubTarget",m_ObjectId="target"},
                new{m_Type="UIData",m_ObjectId="data",m_AutomaticOpacity=automatic},
                new{m_Type="BlockNode",m_ObjectId="rgb",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{At("color")}},
                new{m_Type="BlockNode",m_ObjectId="alpha",m_Name="SurfaceDescription.Alpha",m_Slots=new[]{At("scalar")}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="color",m_Id=0},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="scalar",m_Id=0},
                new{m_Type="RenderTypeBranchNode",m_ObjectId="mode",
                    m_Slots=new[]{At("value"),At("rgbOut"),At("alphaOut")}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="rgbOut",m_Id=5},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="alphaOut",m_Id=6},
                new{m_Type="CustomFunctionNode",m_ObjectId="paint",m_SourceType=1,
                    m_FunctionBody=solid??"unsupported();",m_Slots=new[]{At("value")}},
                new{m_Type="Vector4MaterialSlot",m_ObjectId="value",m_SlotType=1,m_Id=0,m_ShaderOutputName="Ink"}
            };
            var source=new StringWriter();
            foreach(var item in chunks)source.WriteLine(JsonConvert.SerializeObject(item));
            var p=new PanelShader("element","UI",false,new StringReader(source.ToString()),
                mesh:false,colorSpace:linear?UnityEngine.ColorSpace.Linear:UnityEngine.ColorSpace.Gamma);
            p.Finish(null);
            return p;
        }

        [TestCase(1)]
        [TestCase(3)]
        public void InverseLerpOnlyRepairsCollapsedComponents(int width)
        {
            static object At(string id)=>new{m_Id=id};
            object Slot(string key,int id,float x,float y,float z)=>new{
                m_Type=width==1?"Vector1MaterialSlot":"Vector3MaterialSlot",m_ObjectId=key,m_Id=id,
                m_Value=width==1?(object)x:new{x,y,z}};
            var input=new object[]{
                new{m_Type="GraphData",m_ObjectId="root",
                    m_Nodes=new[]{At("map"),At("rgb")},
                    m_Edges=new[]{new{m_OutputSlot=new{m_Node=At("map"),m_SlotId=3},
                        m_InputSlot=new{m_Node=At("rgb"),m_SlotId=0}}}},
                new{m_Type="UniversalUISubTarget",m_ObjectId="target"},
                new{m_Type="BlockNode",m_ObjectId="rgb",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{At("rgbSlot")}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="rgbSlot",m_Id=0},
                new{m_Type="InverseLerpNode",m_ObjectId="map",m_Slots=new[]{At("a"),At("b"),At("t")}},
                Slot("a",0,.25f,1,0),Slot("b",1,.25f,-1,.0001f),Slot("t",2,.5f,-.5f,.5f)
            };
            var source=string.Join("\n",input.Select(i=>JsonConvert.SerializeObject(i)));
            var p=new PanelShader("test","UI",false,new StringReader(source),mesh:false,colorSpace:UnityEngine.ColorSpace.Gamma);
            p.Finish(null);
            var shader=p.Pixel;
            const string match=" == 0.0 ? 1.0 : ";
            Assert.AreEqual(width,shader.Split(new[]{match},System.StringSplitOptions.None).Length-1);
            if(width>1)foreach(char c in "xyz")StringAssert.Contains("."+c+match,shader);
        }

        [TestCase("BranchNode","DynamicVectorMaterialSlot",4)]
        [TestCase("MultiplyNode","DynamicValueMaterialSlot",3)]
        public void DynamicDefaultsFollowConnectedWidthAndKeepEveryChannel(string op,string kind,int width)
        {
            static object At(string id)=>new{m_Id=id};
            static object Connect(string from,int port,string to,int slot)=>new{
                m_OutputSlot=new{m_Node=At(from),m_SlotId=port},
                m_InputSlot=new{m_Node=At(to),m_SlotId=slot}};
            bool branch=op=="BranchNode";
            var input=new object[]{
                new{m_Type="GraphData",m_ObjectId="root",
                    m_Nodes=new[]{At("paint"),At("input"),At("rgb")},
                    m_Edges=new[]{Connect("paint",0,"input",branch?1:0),Connect("input",branch?3:2,"rgb",0)}},
                new{m_Type="UniversalUISubTarget",m_ObjectId="target"},
                new{m_Type="BlockNode",m_ObjectId="rgb",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{At("rgbSlot")}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="rgbSlot",m_Id=0},
                new{m_Type=op,m_ObjectId="input",m_Slots=branch?new[]{At("bool"),At("a"),At("b")}:new[]{At("a"),At("b")}},
                new{m_Type="BooleanMaterialSlot",m_ObjectId="bool",m_Id=0,m_Value=false},
                new{m_Type=kind,m_ObjectId="a",m_Id=branch?1:0},
                new{m_Type=kind,m_ObjectId="b",m_Id=branch?2:1,m_Value=branch?
                    (object)new{x=.5f,y=.25f,z=.75f,w=1f}:new{e00=.5f,e01=.25f,e02=.75f,e03=2f}},
                new{m_Type="CustomFunctionNode",m_ObjectId="paint",m_SourceType=1,
                    m_FunctionBody=branch?"Ink = float4(1,1,1,1);":"Ink = float3(1,1,1);",m_Slots=new[]{At("out")}},
                new{m_Type="Vector"+width+"MaterialSlot",m_ObjectId="out",m_SlotType=1,m_Id=0,m_ShaderOutputName="Ink"}
            };
            var source=string.Join("\n",input.Select(i=>JsonConvert.SerializeObject(i)));
            var p=new PanelShader("test","UI",false,new StringReader(source),mesh:false,colorSpace:UnityEngine.ColorSpace.Gamma);
            p.Finish(null);
            StringAssert.Contains(branch?"vec4(0.5,0.25,0.75,1.0)":"vec3(0.5,0.25,0.75)",p.Pixel);
            StringAssert.Contains("surface.rgb *= surface.a;",p.Pixel);
            Assert.AreEqual(true,(bool)p.Describe()["toolkit"]);
        }

        [Test]
        public void SolidAndTextureUseOneBranchAndElementOpacity()
        {
            var p=Make(true);
            Assert.IsTrue(p.toolkit);
            Assert.IsFalse(p.customInk);
            Assert.AreEqual(1,p.inputs.Count(i=>i.kind=="uiRender"));
            Assert.AreEqual(1,p.inputs.Count(i=>i.kind=="uiColor"));
            StringAssert.Contains("baseTexture",p.Pixel);
            StringAssert.Contains("surface.a *=",p.Pixel);
            StringAssert.DoesNotContain("surface *=",p.Pixel);
            StringAssert.DoesNotContain("surface.a *=",Make(false).Pixel);
            StringAssert.Contains("psLinear(",Make(true,linear:true).Pixel);
        }

        [Test]
        public void PreviewMathSelectsOnlyThePlayerExpression()
        {
            string body="#if defined(SHADERGRAPH_PREVIEW) || defined(SHADERGRAPH_PREVIEW_MAIN)\n"+
                "notSupported();\n#else\nInk = float4(0.375,0,0,1);\n#endif";
            var p=Make(false,body);
            StringAssert.Contains("0.375",p.Pixel);
            StringAssert.DoesNotContain("notSupported",p.Pixel);
            StringAssert.DoesNotContain("SHADERGRAPH_PREVIEW",p.Pixel);
            var custom=Make(true,null,true);
            Assert.IsTrue(custom.customInk);
            StringAssert.DoesNotContain("unsupported",custom.Pixel);
        }

        [Test]
        public void UnknownOrMalformedPlayerConditionsRejectTheGraph()
        {
            foreach(var body in new[]{
                "#ifdef PLATFORM_METAL\nInk=float4(0,0,0,1);\n#endif",
                "#ifndef SHADERGRAPH_PREVIEW\nInk=float4(0,0,0,1);",
                "#if defined(SHADERGRAPH_PREVIEW) || defined(UNKNOWN)\n#endif",
                "#include \"other.hlsl\"\nInk=float4(0,0,0,1);"})
                Assert.Throws<NotSupportedException>(()=>Make(false,body));
        }
        [Test]
        public void IntegerChannelsStayTypedUntilThePort()
        {
            const string bits="uint2 indices = (uint2)(int2)round(float2(-1.5, 2.5));"+
                "indices.x ^= 0x7fffffffu; indices.y >>= 3U; uint sample = indices.x & indices.y;"+
                "Ink.rg = float2(indices); Ink.b = float(sample >> 6); Ink.a=1;";
            string shader=Make(false,bits).Pixel;
            foreach(string token in new[]{"uvec2","ivec2","2147483647u"," >> "," & "," ^ ","mod(","float("})
                StringAssert.Contains(token,shader);
            StringAssert.DoesNotContain("indices",shader);
            StringAssert.DoesNotContain("0x",shader);
        }

        [Test]
        public void IllTypedIntegerOperationsAndIncompleteWritesFailDuringExport()
        {
            foreach(var body in new[]{
                "uint index = 0x100000000u; Ink = index;",
                "uint index = 1u; index <<= 0.5; Ink = index;",
                "uint2 p = uint2(1,2); p.xx = uint2(1,1); Ink = p.x;",
                "float pos = 3.5; Ink = pos ^ 1;",
                "Ink.rg = float2(0,1); Ink.b = 1;",
                "Ink.rgb=1; if (1) Ink.a = 1;",
                "Ink = float4(1,2,3,(1u << 3u)); #define ignored",
                "int4 sample; sample.a=1; Ink=sample;"})
                Assert.Throws<NotSupportedException>(()=>Make(false,body),body);
        }
    }
}
