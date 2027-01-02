using System;
using System.IO;
using System.Linq;
using Newtonsoft.Json;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class SpatialShaderChecks
    {

        [TestCase("UniversalSpriteLitSubTarget",true)]
        [TestCase("UniversalSpriteCustomLitSubTarget",true)]
        [TestCase("UniversalSpriteUnlitSubTarget",true)]
        [TestCase("UniversalLitSubTarget",false)]
        [TestCase("UniversalUnlitSubTarget",false)]
        public void SelectsTheActivePipelineAndItsOwnModel(string model,bool sprite)
        {
            static object Link(string id)=>new{m_Id=id};
            object[] records={
                new{m_Type="GraphData",m_ObjectId="graph",m_ActiveTargets=new[]{Link("current")},
                    m_Nodes=Array.Empty<object>(),m_Edges=Array.Empty<object>()},
                new{m_Type="UniversalTarget",m_ObjectId="old",m_ActiveSubTarget=Link("stale")},
                new{m_Type=sprite?"UniversalLitSubTarget":"UniversalSpriteLitSubTarget",m_ObjectId="stale"},
                new{m_Type="UniversalTarget",m_ObjectId="current",m_ActiveSubTarget=Link("model")},
                new{m_Type=model,m_ObjectId="model"}
            };
            string source=string.Join("\n",records.Select(r=>JsonConvert.SerializeObject(r)));
            Assert.AreEqual(sprite,PanelShader.SpriteTarget("memory",new StringReader(source)));
        }

        [TestCase("ColorRGBMaterialSlot",0,true)]
        [TestCase("ColorRGBMaterialSlot",1,false)]
        [TestCase("Vector3MaterialSlot",0,false)]
        public void MeshConstantsDistinguishColorPickersFromOrdinaryVectors(string slot,int mode,bool srgb)
        {
            static object Link(string id)=>new{m_Id=id};
            object[] records={
                new{m_Type="GraphData",m_ObjectId="g",m_Nodes=new[]{Link("paint")},m_Edges=Array.Empty<object>()},
                new{m_Type="UniversalTarget",m_ObjectId="target",m_ActiveSubTarget=Link("lit")},
                new{m_Type="UniversalLitSubTarget",m_ObjectId="lit"},
                new{m_Type="BlockNode",m_ObjectId="paint",m_Name="SurfaceDescription.BaseColor",m_Slots=new[]{Link("pin")}},
                new{m_Type=slot,m_ObjectId="pin",m_Id=0,m_Value=new{x=.5,y=.02,z=1},m_ColorMode=mode}
            };
            var text=string.Join("\n",records.Select(r=>JsonConvert.SerializeObject(r)));
            var graph=new PanelShader("sg0","memory",false,new StringReader(text),true);
            graph.Finish(null,1,false,false);
            bool decode=srgb&&UnityEngine.QualitySettings.activeColorSpace==UnityEngine.ColorSpace.Linear;
            StringAssert.Contains(decode?"vec3 albedo = vec3(0.21404114,0.00154798762,1.0);":
                "vec3 albedo = vec3(0.5,0.02,1.0);",graph.Pixel);
        }

        [Test]
        public void ColorTransferPreservesExtendedValuesAndDecodesOnlySrgbChannels()
        {
            Assert.AreEqual(.21404114048,PanelShader.ColorChannel(.5,true),1e-9);
            Assert.AreEqual(.02/12.92,PanelShader.ColorChannel(.02,true),1e-10);
            Assert.AreEqual(3,PanelShader.ColorChannel(3,true,true));
            Assert.AreEqual(.5,PanelShader.ColorChannel(.5,false));
            Assert.AreEqual(.5,PanelShader.ColorChannel(.5,false,true));
            Assert.AreEqual(.735356983,PanelShader.ColorChannel(.5,false,true,true),1e-8);
        }

        // Build a graph with real serialization boundaries and deliberately
        // unrelated object IDs. No URP package is required by this test.
        static PanelShader Compile(string body="shade = basePigment;",int workflow=1,bool lit=true,
            bool clear=false,bool external=false,string port="basePigment",bool vertex=false,string input=null,bool frame=false,
            int? direction=0,int firstId=2,bool panel=false)
        {
            static object Link(string id)=>new{m_Id=id};
            static object Edge(string from,int a,string to,int b)=>new{
                m_OutputSlot=new{m_Node=Link(from),m_SlotId=a},m_InputSlot=new{m_Node=Link(to),m_SlotId=b}};
            object[] data={
                new{m_Type="GraphData",m_ObjectId="g",m_Nodes=new[]{Link("call"),Link("output"),Link("threshold"),Link("tint"),Link("rough"),Link("frame")},
                    m_Edges=frame?new[]{Edge("tint",0,"frame",0),Edge("frame",1,"call",2),Edge("call",7,"output",0)}:
                        new[]{Edge("tint",0,"call",2),Edge("call",7,"output",0)}},
                new{m_Type="TransformNode",m_ObjectId="frame",m_Slots=new[]{Link("normal")},m_Conversion=new{from=3,to=2},
                    m_ConversionType=2,m_Normalize=false},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="normal",m_Id=0},
                new{m_Type="UniversalTarget",m_ObjectId="target",m_ActiveSubTarget=Link("lit"),m_AlphaClip=true,m_RenderFace=0},
                new{m_Type="UniversalLitSubTarget",m_ObjectId="inactive",m_ClearCoat=true},
                new{m_Type=lit?"UniversalLitSubTarget":"UniversalUnlitSubTarget",m_ObjectId="lit",
                    m_WorkflowMode=workflow,m_ClearCoat=clear},
                new{m_Type=input??"PropertyNode",m_ObjectId="tint",m_Property=Link("ref")},
                new{m_Type="Vector3ShaderProperty",m_ObjectId="ref",m_DefaultReferenceName="_Pigment",
                    m_Value=new{x=.25,y=.5,z=1.0}},
                new{m_Type="CustomFunctionNode",m_ObjectId="call",m_SourceType=external?0:1,m_FunctionBody=body,
                    m_FunctionName="doNotInject",m_Slots=new[]{Link("a"),Link("b")}},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="a",m_Id=firstId,m_ShaderOutputName=port,m_SlotType=direction},
                new{m_Type="Vector3MaterialSlot",m_ObjectId="b",m_Id=7,m_ShaderOutputName="shade",m_SlotType=1},
                new{m_Type="BlockNode",m_ObjectId="output",m_Slots=new[]{Link("pin")},
                    m_Name=vertex?"VertexDescription.Position":"SurfaceDescription.BaseColor"},
                new{m_Type="ColorRGBMaterialSlot",m_ObjectId="pin",m_Id=0},
                new{m_Type="BlockNode",m_ObjectId="threshold",m_Slots=new[]{Link("cut")},m_Name="SurfaceDescription.AlphaClipThreshold"},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="cut",m_Id=0,m_Value=.375},
                new{m_Type="BlockNode",m_ObjectId="rough",m_Slots=new[]{Link("polish")},m_Name="SurfaceDescription.Smoothness"},
                new{m_Type="Vector1MaterialSlot",m_ObjectId="polish",m_Id=0,m_Value=.625}
            };
            var text=new StringWriter();
            foreach(var item in data)text.WriteLine(JsonConvert.SerializeObject(item));
            var program=new PanelShader("sg0","memory",false,new StringReader(text.ToString()),!panel);
            program.Finish(null,2,true,true);
            return program;
        }

        [TestCase(0)]
        [TestCase(1)]
        public void LitGraphUsesSceneLightsProbesFogAndUnconnectedBlockValues(int workflow)
        {
            var p=Compile(workflow:workflow);
            Assert.IsTrue(p.forward);
            Assert.AreEqual(0,p.face);
            StringAssert.Contains(" < 0.375) discard;",p.Pixel);
            StringAssert.Contains("1.0 - clamp(0.625",p.Pixel);
            StringAssert.Contains(workflow==0?"vec3 f0 = specColor":"vec3 f0 = mix",p.Pixel);
            StringAssert.Contains("lamp1Input",p.Pixel);
            StringAssert.DoesNotContain("lamp2Input",p.Pixel);
            StringAssert.Contains("hazeTermsInput",p.Pixel);
            StringAssert.Contains("probeMap1Input.sample",p.Pixel);
            Assert.AreEqual(2,p.inputs.Count(i=>i.Sampler));
            Assert.AreEqual(1,p.Describe()["parameters"].Count());
            Assert.AreEqual("_Pigment",(string)p.Describe()["parameters"][0][1]);
            Assert.AreEqual(p.inputs.Count,p.inputs.Select(i=>i.slot).Distinct().Count());
        }

        [Test]
        public void UnlitMeshSkipsForwardBindingsAndPerRendererSpriteTint()
        {
            var p=Compile(lit:false);
            Assert.IsFalse(p.forward);
            Assert.AreEqual(1,p.inputs.Count);
            StringAssert.DoesNotContain("lamp",p.Pixel);
            StringAssert.DoesNotContain("colorInput1",p.Pixel);
            StringAssert.Contains("result = surface;",p.Pixel);
        }

        [TestCase(true)]
        [TestCase(false)]
        public void IncidentLightUniformFollowsItsShaderStage(bool vertex)
        {
            var p=Compile(lit:false,input:"MainLightDirectionNode",vertex:vertex);
            var source=p.inputs.Single(i=>i.slot=="sunDirection");
            Assert.AreEqual(vertex,source.vertex);
            Assert.AreNotEqual(vertex,source.pixel);
            Assert.IsTrue((bool)p.Describe()["mainLight"]);
            Assert.IsEmpty(p.Describe()["parameters"]);
            StringAssert.Contains("sunDirectionInput.xyz",vertex?p.Vertex:p.Pixel);
        }

        [TestCase(false)]
        [TestCase(true)]
        public void SurfaceViewUsesOneProjectionBindingForLitAndUnlit(bool lit)
        {
            var p=Compile(lit:lit,input:"ViewDirectionNode");
            var source=p.inputs.Single(i=>i.slot=="viewAxis");
            Assert.IsTrue(source.pixel);
            Assert.IsFalse(source.vertex);
            StringAssert.Contains("viewAxisInput.w",p.Pixel);
            StringAssert.Contains("system.getViewVector()",p.Pixel);
            if(!lit){
                Assert.IsTrue((bool)p.Describe()["viewDirection"]);
                Assert.IsTrue((bool)p.Describe()["axes"]);
            }
        }

        [Test]
        public void UnlitNormalUsesTangentFrameAndInversePlacementWithoutBrightnessScaling()
        {
            var p=Compile(lit:false,frame:true);
            Assert.IsTrue(p.tangent);
            Assert.IsTrue((bool)p.Describe()["axes"]);
            Assert.AreEqual(3,p.inputs.Count(i=>i.kind=="forward"));
            StringAssert.Contains("getSurfaceTangentWorldSpace()",p.Pixel);
            StringAssert.Contains("getSurfaceBitangentWorldSpace()",p.Pixel);
            StringAssert.Contains("length(axisXInput.xyz)",p.Pixel);
            StringAssert.DoesNotContain("haze",p.Pixel);
        }

        [Test]
        public void PanelAndMeshVariantsUseTheSameUnlitCameraAndTangentSpace()
        {
            foreach(var input in new[]{"ViewDirectionNode","MainLightDirectionNode","NormalVectorNode"}){
                var surface=Compile(lit:false,input:input);
                var graphic=Compile(lit:false,input:input,panel:true);
                Assert.IsNull(graphic.Describe()["mesh"]);
                Assert.IsNull(graphic.Describe()["forward"]);
                foreach(var name in new[]{"axes","viewDirection","tangent","mainLight"})
                    Assert.AreEqual(surface.Describe()[name]?.ToString(),graphic.Describe()[name]?.ToString(),input+" "+name);
                CollectionAssert.AreEqual(surface.inputs.Where(i=>i.kind=="forward").Select(i=>i.slot),
                    graphic.inputs.Where(i=>i.kind=="forward").Select(i=>i.slot));
                if(input=="ViewDirectionNode"){
                    StringAssert.Contains("viewAxisInput.w",graphic.Pixel);
                    StringAssert.Contains("system.getViewVector()",graphic.Pixel);
                    Assert.AreEqual(4,graphic.inputs.Count(i=>i.kind=="forward"));
                }
            }
            var tangent=Compile(lit:false,frame:true,panel:true);
            Assert.IsTrue((bool)tangent.Describe()["tangent"]);
            StringAssert.Contains("getSurfaceTangentWorldSpace()",tangent.Pixel);
            Assert.AreEqual(3,tangent.inputs.Count(i=>i.kind=="forward"));
        }

        [Test]
        public void InlineMathIsTypedAndPrivateToItsStage()
        {
            var p=Compile(@"// local ID and a branch
                float energy = dot(basePigment, basePigment);
                if (energy < 1e-4f) { shade = float3(1, 0, 0); return; }
                float3 temp = basePigment * rsqrt(energy);
                shade = lerp(temp.bgr, temp, saturate(energy));",vertex:true);
            StringAssert.Contains("inversesqrt",p.Vertex);
            StringAssert.Contains("mix(",p.Vertex);
            StringAssert.Contains(".zyx",p.Vertex);
            StringAssert.DoesNotContain("doNotInject",p.Vertex);
            StringAssert.DoesNotContain("basePigment",p.Vertex);
            StringAssert.DoesNotContain("energy",p.Vertex);
            StringAssert.DoesNotContain("return;",p.Vertex);
            StringAssert.DoesNotContain("psParam0Input",p.Pixel);
            Assert.IsTrue(p.inputs.Single(i=>i.key=="_Pigment").vertex);
        }

        [TestCase(null,2,"port 1 needs an integer m_SlotType")]
        [TestCase(2,2,"port 1 must be an input or output")]
        [TestCase(0,7,"port 2 duplicates id 7")]
        public void MalformedCustomFunctionIdentifiesThePort(int? direction,int id,string message)
        {
            var failure=Assert.Throws<NotSupportedException>(()=>Compile(direction:direction,firstId:id));
            StringAssert.Contains(message,failure.Message);
        }

        [TestCase("if (basePigment.x > 0) { shade=basePigment; }", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(Branch)")]
        [TestCase("float3 x; shade=x;", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(UninitializedValue)")]
        [TestCase("shade = float3(1,0,0); while(1) {}", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(Loop)")]
        [TestCase("shade = system.getSurfaceNormalWorldSpace();", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(SystemCall)")]
        [TestCase("shade = basePigment; #include <foreign>", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(Include)")]
        [TestCase("shade = basePigment.x; /*", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(UnclosedComment)")]
        [TestCase("shade = basePigment; } void main() {", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(ExtraEntryPoint)")]
        [TestCase("shade = basePigment.qzy;", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(InvalidSwizzle)")]
        [TestCase("shade = normalize(basePigment,1);", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(ExcessArguments)")]
        [TestCase("shade = float3(1,2);", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(ShortConstructor)")]
        [TestCase("shade = 1e40;", TestName=nameof(InvalidInlineCodeCannotEnterAGeneratedMaterial)+"(NonFiniteLiteral)")]
        public void InvalidInlineCodeCannotEnterAGeneratedMaterial(string body)
        {
            Assert.Throws<NotSupportedException>(()=>Compile(body));
        }

        [Test]
        public void RejectExternalFunctionsMalformedPortsAndUnsupportedLighting()
        {
            Assert.Throws<NotSupportedException>(()=>Compile(external:true));
            Assert.Throws<NotSupportedException>(()=>Compile(clear:true));
            Assert.Throws<NotSupportedException>(()=>Compile(port:"x;discard;"));
            Assert.Throws<NotSupportedException>(()=>Compile(vertex:true,body:"clip(-1);shade=0;"));
            Assert.Throws<NotSupportedException>(()=>Compile("shade="+new string('(',100)+"1"+new string(')',100)+";"));
        }
    }
}
