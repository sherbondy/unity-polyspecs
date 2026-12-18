using System;
using System.IO;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class PanelShaderChecks
    {
#if UNITY_6000_7_OR_NEWER
        [Test]
        public void PanelClassNamesAreIndependentOfTheEditorStringTable()
        {
            var names=new[]{"BLUE","blue","cell","cell--active","panel"};
            var element=new UnityEngine.UIElements.VisualElement();
            for(int i=names.Length-1;i>=0;i--)element.AddToClassList(names[i]);
            element.AddToClassList("cell");
            CollectionAssert.AreEqual(names,SceneCompiler.ExportClassNames(element));
            Assert.IsTrue(element.ClassListContains("cell--active"));
            element.RemoveFromClassList("cell--active");
            CollectionAssert.AreEqual(new[]{"BLUE","blue","cell","panel"},SceneCompiler.ExportClassNames(element));
        }
#endif

        // A small connected graph in memory avoids requiring a particular
        // render pipeline or Shader Graph authoring package to run these.
        static PanelShader Make(string kind,string block="SurfaceDescription.BaseColor",bool cyclic=false)
        {
            static object Link(string id)=>new{m_Id=id};
            static object Edge(string from,int a,string to,int b)=>new{
                m_OutputSlot=new{m_Node=Link(from),m_SlotId=a},m_InputSlot=new{m_Node=Link(to),m_SlotId=b}};
            var edges=new JArray{JObject.FromObject(Edge("value",0,"sink",0))};
            if(cyclic)edges.Add(JObject.FromObject(Edge("value",0,"value",0)));
            object[] objects={
                new{m_Type="GraphData",m_ObjectId="root",m_Nodes=new[]{Link("value"),Link("sink"),Link("unused")},m_Edges=edges},
                new{m_Type="UniversalSpriteUnlitSubTarget",m_ObjectId="target"},
                new{m_Type="BlockNode",m_ObjectId="sink",m_Name=block,m_Slots=new[]{Link("input")}},
                new{m_Type="CustomFunctionNode",m_ObjectId="unused",m_FunctionBody="untrustedSource"},
                new{m_Type=kind+"Node",m_ObjectId="value",m_Name="untrustedSource",m_Property=Link("ref"),m_Slots=new[]{Link("input")}},
                new{m_Type="Vector3ShaderProperty",m_ObjectId="ref",m_DefaultReferenceName="_Ink",m_Value=new{x=.25,y=.5,z=1.0}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="input",m_Id=0,m_Value=new{x=0,y=0,z=0}},
            };
            var text=new StringWriter();
            foreach(var item in objects)text.WriteLine(JsonConvert.SerializeObject(item));
            var result=new PanelShader("sg0","test",false,new StringReader(text.ToString()));
            result.Finish(null);
            return result;
        }

        [TestCase("SurfaceDescription.BaseColor")]
        [TestCase("SurfaceDescription.SpriteColor")]
        public void BothSpriteOutputLayoutsBindTypedProperties(string block)
        {
            var p=Make("Property",block);
            Assert.AreEqual(1,p.inputs.Count);
            Assert.AreEqual("_Ink",p.inputs[0].key);
            Assert.AreEqual(3,p.inputs[0].width);
            StringAssert.Contains("psParam0Input",p.Pixel);
            StringAssert.DoesNotContain("untrustedSource",p.Pixel);
            Assert.AreEqual("",p.Vertex);
        }

        [Test]
        public void RejectsUnsupportedReachableOperationsAndCycles()
        {
            Assert.Throws<NotSupportedException>(()=>Make("CustomFunction"));
            Assert.Throws<NotSupportedException>(()=>Make("Negate",cyclic:true));
            Assert.Throws<NotSupportedException>(()=>PanelShader.Scalar(double.NaN));
        }

        [Test]
        public void FixedGradientMasksPartitionTheGeometry()
        {
            double split=PanelShader.FixedThreshold(.33000686,1);
            Assert.That(split,Is.EqualTo(.3367067914).Within(1e-7));
            for(int i=0;i<96;i++){
                double uv=(i+.5)/96;
                double a=uv<split?1:0;
                double b=uv>=PanelShader.FixedThreshold(.333,.667)&&uv<PanelShader.FixedThreshold(.667,1)?1:0;
                double c=uv>=PanelShader.FixedThreshold(.667,1)?1:0;
                Assert.That(a+b+c,Is.EqualTo(1));
            }
        }
    }
}
