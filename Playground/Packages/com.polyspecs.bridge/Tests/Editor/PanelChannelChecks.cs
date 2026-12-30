using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class PanelChannelChecks
    {
        static PanelShader Graph(int channel=1, string mode="", int width=4, bool property=false,
            bool exposed=true, int declaration=-1, bool fragment=false)
        {
            static object Link(string id)=>new{m_Id=id};
            static object Edge(string from,string to)=>new{
                m_OutputSlot=new{m_Node=Link(from),m_SlotId=0},m_InputSlot=new{m_Node=Link(to),m_SlotId=0}};
            const string label="Artist Label";
            var nodes=new[]{"attr","block","value","color","alpha","parameter"};
            var edges=new[]{Edge("attr","block"),Edge(fragment?"attr":"value","color"),
                Edge(property?"parameter":"value","alpha")};
            object[] items={
                new{m_Type="GraphData",m_ObjectId="root",m_Nodes=nodes.Select(Link).ToArray(),m_Edges=edges},
                new{m_Type="UniversalUISubTarget",m_ObjectId="target"},
                new{m_Type="BlockNode",m_ObjectId="color",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{Link("vector")}},
                new{m_Type="BlockNode",m_ObjectId="alpha",m_Name="SurfaceDescription.Alpha",m_Slots=new[]{Link("single")}},
                new{m_Type="BlockNode",m_ObjectId="block",m_Name="VertexDescription.CustomInterpolator",
                    m_SerializedDescriptor="VertexDescription."+label+"#4#"+mode,m_Slots=new[]{Link("vector")}},
                new{m_Type="UVNode",m_ObjectId="attr",m_OutputChannel=channel,m_Slots=new[]{Link("vector")}},
                new{m_Type="CustomInterpolatorNode",m_ObjectId="value",customBlockNodeName=label,
                    serializedType=width,m_Slots=new[]{Link("vector")}},
                new{m_Type="Vector4MaterialSlot",m_ObjectId="vector",m_Id=0,m_Value=new{x=0,y=0,z=0,w=0}},
                new{m_Type="PropertyNode",m_ObjectId="parameter",m_Property=Link("ref"),m_Slots=new[]{Link("single")}},
                new{m_Type="Vector1ShaderProperty",m_ObjectId="ref",m_DefaultReferenceName="_Pulse",m_Value=.5,
                    overrideHLSLDeclaration=declaration>=0,hlslDeclarationOverride=declaration,m_GeneratePropertyBlock=exposed},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="single",m_Id=0,m_Value=0}
            };
            var text=new StringWriter();
            foreach(var item in items)text.WriteLine(JsonConvert.SerializeObject(item));
            var shader=new PanelShader("test","memory",false,new StringReader(text.ToString()),false,UnityEngine.ColorSpace.Gamma);
            shader.Finish(null);
            return shader;
        }

        [TestCase(1,"",false)]
        [TestCase(2,"linear",false)]
        [TestCase(3,"nointerpolation",true)]
        public void ASharedVertexOutputUsesOnePortAndPreservesItsQualifier(int channel,string mode,bool flat)
        {
            var graph=Graph(channel,mode);
            Assert.AreEqual(1<<(channel-1),(int)graph.Describe()["panelUV"]);
            Assert.AreEqual(0,graph.pixelChannels);
            Assert.AreEqual(flat?1:0,graph.flatChannels);
            Assert.AreEqual(1,graph.varyings.Count);
            StringAssert.Contains("psUV"+channel,graph.Vertex);
            StringAssert.Contains("psSend0",graph.Vertex);
            StringAssert.Contains("psReceive0",graph.Pixel);
            StringAssert.DoesNotContain("Artist Label",graph.Pixel+graph.Vertex);
        }

        [Test]
        public void FragmentCoordinatesDoNotDependOnAConnectedVertexPosition()
        {
            var graph=Graph(2,fragment:true,property:true);
            Assert.AreEqual(2,graph.pixelChannels);
            Assert.AreEqual(0,graph.vertexChannels);
            Assert.IsEmpty(graph.varyings);
            StringAssert.Contains("psUV2",graph.Pixel);
        }

        [TestCase(true,-1,false)]
        [TestCase(false,-1,true)]
        [TestCase(true,1,true)]
        [TestCase(false,2,false)]
        public void ScalarGlobalsDoNotOccupySamplerOrKeywordFlags(bool exposed,int declaration,bool external)
        {
            var graph=Graph(property:true,exposed:exposed,declaration:declaration);
            var row=graph.inputs.Single(i=>i.key=="_Pulse").Describe();
            Assert.AreEqual(external?8:4,row.Count);
            if(!external)return;
            for(int i=4;i<7;i++)Assert.AreEqual(JTokenType.Null,row[i].Type);
            Assert.AreEqual(1,(int)row[7]);
        }
        [Test]
        public void InvalidCoordinatesDescriptorsAndInterpolationModesStopExport()
        {
            Assert.Throws<NotSupportedException>(()=>Graph(4));
            Assert.Throws<NotSupportedException>(()=>Graph(width:2));
            Assert.Throws<NotSupportedException>(()=>Graph(mode:"unknown"));
        }
    }
}
