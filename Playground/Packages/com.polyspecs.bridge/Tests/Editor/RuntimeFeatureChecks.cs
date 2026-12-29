#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using Unity.Mathematics;
using UnityEngine;
using UnityEngine.InputSystem;

namespace PolySpecs.Checks.Editor
{
    public sealed class RuntimeFeatureChecks
    {
        static float Terrain(float3 p)
        {
            var stored=(half3)p;
            return noise.snoise((float3)stored);
        }

        static float3 Face(float3 forward,float3 up)
        {
            var rotation=quaternion.LookRotationSafe(forward,up);
            var matrix=new float4x4(rotation,new float3(4,5,6));
            return math.forward(math.quaternion(matrix));
        }

        static unsafe uint Pack(int4 value,bool4 mask)
        {
            int* lanes=stackalloc int[4];
            int length=math.compress(lanes,0,value,mask);
            return math.hash(lanes,length*sizeof(int),37);
        }

        static float Echo(AudioEchoFilter filter)=>filter.decayRatio;
        static RaycastCommand Cast(Vector3 origin,Vector3 direction)=>
            new RaycastCommand(origin,direction,new QueryParameters(31),4f);
        static void Register(string layout)=>InputSystem.RegisterLayout(layout);
        static Joystick Stick()=>Joystick.current;
        static float Value(float x)=>x*x;

        static ScriptCompiler Compile(string name) => Compile(name,out _);
        static ScriptCompiler Compile(string name,out string output)
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            var entry=typeof(RuntimeFeatureChecks).GetMethod(name,BindingFlags.Static|BindingFlags.NonPublic);
            // Use the exporter's type scope for closed generic receivers.
            string program=null;
            compiler.CaptureTypes(()=>{
                compiler.RegisterCallback(entry);
                program=compiler.Compile();
            });
            output=program;
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsNotEmpty(output);
            return compiler;
        }

        // Use different declaration layouts as the two sides of the
        // image boundary. A matching name alone is insufficient.
        class EditorRow<T>
        {
            public int editorOnly=1;
            public T amount=default;
        }

        class PlayerRow<T>
        {
            public T amount=default;
        }

        class DerivedRow : PlayerRow<float> {}
        class StaticRow { public static float amount=1; }

        [Test]
        public void FieldHandlesReferToTheProjectedDeclaration()
        {
            var compiler=new ScriptCompiler(new BuildReport());
            var source=typeof(EditorRow<float>).GetField("amount");
            var target=typeof(PlayerRow<float>);
            var field=compiler.DeclaredField(source,target);
            Assert.AreEqual(target,field.DeclaringType);
            Assert.AreEqual(target.GetField("amount").MetadataToken,field.MetadataToken);
            Assert.AreNotEqual(source.MetadataToken,field.MetadataToken);
            Assert.AreSame(field,compiler.DeclaredField(field,target));
            foreach(var owner in new[]{typeof(PlayerRow<int>),typeof(DerivedRow),typeof(StaticRow)})
                Assert.Throws<System.NotSupportedException>(()=>compiler.DeclaredField(source,owner));
        }

        static System.Linq.Expressions.Expression<System.Func<InputAction,float>> ReadAxis()
            =>action=>action.ReadValue<float>();

        [Test]
        public void ReflectedGenericEngineCallsUseThePublicBinding()
        {
            Compile(nameof(ReadAxis),out var code);
            StringAssert.Contains("R.call(\"InputSystem.InputAction\",\"ReadValue\",",code);
        }

        [TestCase(nameof(Terrain))]
        [TestCase(nameof(Face))]
        [TestCase(nameof(Pack))]
        public void MathematicsUsesTheInstalledImplementation(string name)
        {
            var compiler=Compile(name);
            if(name==nameof(Pack))Assert.IsTrue(compiler.UsesAddresses);
            else Assert.IsTrue(compiler.UsesNumerics);
            if(name==nameof(Face))Assert.IsTrue(compiler.UsesRotations);
        }

        [TestCase(nameof(Register))]
        [TestCase(nameof(Stick))]
        [TestCase(nameof(Cast))]
        [TestCase(nameof(Echo))]
        [TestCase(nameof(Value))]
        public void OnlySelectedFeaturesPullInTheirRuntimeDependencies(string name)
        {
            var compiler=Compile(name);
            Assert.AreEqual(name==nameof(Register),compiler.UsesLayoutLibrary);
            Assert.AreEqual(name is nameof(Register) or nameof(Stick),compiler.UsesSensors);
            if(compiler.UsesSensors)Assert.IsTrue(compiler.UsesInputEvents);
            Assert.AreEqual(name==nameof(Cast),compiler.UsesPhysicsCommands);
            if(compiler.UsesPhysicsCommands){
                Assert.IsTrue(compiler.UsesLocalPhysics);
                Assert.IsTrue(compiler.UsesBuffers);
                Assert.IsTrue(compiler.UsesJobs);
            }
            Assert.AreEqual(name==nameof(Echo),compiler.FiltersSound);
            if(compiler.FiltersSound)Assert.IsTrue(compiler.UsesVoices);
        }
    }
}
#endif
