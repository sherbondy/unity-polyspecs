using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class AdjustmentChecks
    {
        static PanelShader Compile(string node,int source=0,int mode=0)
        {
            static object Link(string id)=>new{m_Id=id};
            var slots=new[]{0,1,2,3,5};
            var edge=new{
                m_OutputSlot=new{m_Node=Link("op"),m_SlotId=source},
                m_InputSlot=new{m_Node=Link("sink"),m_SlotId=0}};
            var text=new StringWriter();
            void Emit(object record)=>text.WriteLine(JsonConvert.SerializeObject(record));
            Emit(new{m_Type="GraphData",m_ObjectId="root",m_Nodes=new[]{Link("op"),Link("sink")},m_Edges=new[]{edge}});
            Emit(new{m_Type="UniversalSpriteUnlitSubTarget",m_ObjectId="target"});
            Emit(new{m_Type="BlockNode",m_ObjectId="sink",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{Link("value0")}});
            Emit(new{m_Type=node+"Node",m_ObjectId="op",m_Slots=slots.Select(i=>Link("value"+i)),m_HueMode=mode,
                m_ChannelMixer=new{outRed=new{x=0,y=1,z=0},outGreen=new{x=1,y=0,z=0},outBlue=new{x=0,y=0,z=1}},
                m_BlueChannel=true});
            foreach(int id in slots)
                Emit(new{m_Type=id==0?"Vector3MaterialSlot":"Vector1MaterialSlot",m_ObjectId="value"+id,
                    m_Id=id,m_Value=id==0?(object)new{x=.27,y=.5,z=1.2}:.25});
            var program=new PanelShader("sg0","paint",false,new StringReader(text.ToString()));
            program.Finish(null);
            return program;
        }

        [TestCase(0,"cameraPosition",".xyz")]
        [TestCase(1,"cameraDirection",".xyz")]
        [TestCase(2,"cameraPosition",".w")]
        [TestCase(3,"cameraPlanes",".x")]
        [TestCase(4,"cameraPlanes",".y")]
        [TestCase(5,"cameraDirection",".w")]
        [TestCase(6,"cameraPlanes",".z")]
        [TestCase(7,"cameraPlanes",".w")]
        public void CameraOutputsUsePerDrawBindings(int output,string key,string component)
        {
            var p=Compile("Camera",output);
            Assert.AreEqual(1,p.inputs.Count);
            Assert.AreEqual(key,p.inputs[0].kind);
            StringAssert.Contains("psParam0Input)"+component,p.Pixel);
        }

        [TestCase("InvertColors",1,"abs(vec3(0.0,0.0,1.0)")]
        [TestCase("ChannelMixer",1,"vec3(0.0,1.0,0.0)")]
        [TestCase("Contrast",2,"0.21763764")]
        [TestCase("Hue",2,"/ 360.0")]
        [TestCase("Saturation",2,"0.2126729")]
        [TestCase("ReplaceColor",4,"distance(")]
        [TestCase("WhiteBalance",3,"psBalance(")]
        public void CompileAdjustment(string node,int output,string token)
        {
            var p=Compile(node,output);
            StringAssert.Contains(token,p.Pixel);
            Assert.IsEmpty(p.inputs);
        }

        [Test]
        public void NormalizedHueUsesTurns()
        {
            var p=Compile("Hue",2,1);
            StringAssert.Contains("psHue(",p.Pixel);
            StringAssert.DoesNotContain("/ 360.0",p.Pixel);
        }

        [Test]
        public void UnknownControlValuesDoNotChangeTheOutputSilently()
        {
            Assert.Throws<NotSupportedException>(()=>Compile("Hue",2,5));
            Assert.Throws<NotSupportedException>(()=>Compile("Camera",8));
        }
    }
}
