using System;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;
using UnityEngine.VFX;

namespace PolySpecs.Checks.Editor
{
    public sealed class GraphVariantChecks
    {
        static float ReadGameState()=>throw new InvalidOperationException("The scanner must not execute a property getter.");

        static class Keys
        {
            public static readonly int Force=Shader.PropertyToID("Force");
            public static readonly string Tint="Tint";
            public static readonly int Unknown=37;
            public static int Dynamic=Shader.PropertyToID("Mutable");
            static Keys()=>throw new InvalidOperationException("Never run a user initializer while baking.");
        }

        static void ConfigureKeys(VisualEffect fx)
        {
            fx.SetFloat(Keys.Force,-.25f);
            fx.SetVector3(Keys.Tint,new Vector3(.3f,.6f,.7f));
            fx.SetFloat(Keys.Unknown,2f);
            fx.SetFloat(Keys.Dynamic,3f);
        }

        [Test]
        public void StoredShaderKeysAreReadFromLiteralInitializersOnly()
        {
            var writes=new ScriptCompiler.GraphLiterals();
            var setup=typeof(GraphVariantChecks).GetMethod(nameof(ConfigureKeys),BindingFlags.Static|BindingFlags.NonPublic);
            writes.ScanMethod(setup);
            writes.ScanMethod(setup);
            CollectionAssert.AreEquivalent(new[]{"Force","Tint"},writes.values.Select(x=>x.name));
            Assert.AreEqual(-.25f,writes.values.Single(x=>x.name=="Force").value);
            Assert.AreEqual(new Vector3(.3f,.6f,.7f),writes.values.Single(x=>x.name=="Tint").value);
        }

        static void Configure(VisualEffect fx,string computed)
        {
            fx.SetFloat("Height",2f);
            fx.SetFloat(Shader.PropertyToID("Height"),3.125f);
            fx.SetFloat("Height",2f);
            fx.SetVector3("Scale",new Vector3(1f,2f,3f));
            fx.SetVector4("Color",new Vector4(.25f,.5f,.75f,1f));
            fx.SetUInt("Integer",uint.MaxValue);
            fx.SetBool("Visible",true);
            fx.SetInt("Signed",-3);
            fx.SetFloat(computed,93f);
            fx.SetFloat("Random",ReadGameState());
        }

        [Test]
        public void ScalarAndVectorLiteralsExcludeVariableKeysAndCalls()
        {
            var writes=new ScriptCompiler.GraphLiterals();
            writes.ScanMethod(typeof(GraphVariantChecks).GetMethod(nameof(Configure),BindingFlags.Static|BindingFlags.NonPublic));
            Assert.AreEqual(7,writes.values.Count);
            CollectionAssert.AreEquivalent(new object[]{2f,3.125f,new Vector3(1,2,3),new Vector4(.25f,.5f,.75f,1),
                uint.MaxValue,true,-3},writes.values.Select(x=>x.value));
            var source=new GraphSignature("asset",new[]{("Height",typeof(float),"2"),("Scale",typeof(Vector3),"(1, 1, 1)")});
            var plans=source.Cases(writes,out var limited);
            Assert.IsFalse(limited);
            Assert.AreEqual(3,plans.Count);
            Assert.AreEqual(1,plans.Count(p=>p.Length==2));
            Assert.AreEqual(3,plans.Select(p=>source.Key(p)).Distinct().Count());
            Assert.IsFalse(plans.Any(p=>source.Key(p)==source.Key()));
            var pair=plans.Single(p=>p.Length==2);
            Assert.AreEqual(source.Key(pair),source.Key(pair.Reverse().ToArray()));
        }

        [Test]
        public void CapturePlansRemainBoundedAndDeterministic()
        {
            var source=new GraphSignature("asset",new[]{("Size",typeof(float),"1"),("Y",typeof(float),"0")});
            var up=new ScriptCompiler.GraphLiterals();
            var down=new ScriptCompiler.GraphLiterals();
            for(int i=1;i<=8;i++){
                foreach(var k in new[]{"Size","Y"}){
                    up.Add(new ScriptCompiler.GraphValue(k,(float)i));
                    down.Add(new ScriptCompiler.GraphValue(k,9f-i));
                }
            }
            var p=source.Cases(up,out bool limited);
            var q=source.Cases(down,out bool again);
            Assert.IsTrue(limited&&again);
            Assert.AreEqual(GraphSignature.Limit,p.Count);
            Assert.IsTrue(p.All(row=>row.Length==1));
            CollectionAssert.AreEqual(p.Select(row=>source.Key(row)),q.Select(row=>source.Key(row)));
        }
    }
}
