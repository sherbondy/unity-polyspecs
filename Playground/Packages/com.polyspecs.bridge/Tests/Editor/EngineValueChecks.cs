#if UNITY_6000_7_OR_NEWER
using System;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class EngineValueChecks
    {
        static float Aim(in Vector3 direction,in Vector3 forward,in Vector3 normal,Plane plane,in Ray ray,out float distance)
        {
            var angle=Vector3.SignedAngle(in direction,in forward,in normal);
            return plane.Raycast(in ray,out distance)?angle:0;
        }

        static string Describe(Vector3 vector, Rect window)
        {
            return vector.ToString()+window.GetHashCode();
        }

        static BuildReport Build(string method)
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(EngineValueChecks).GetMethod(method,BindingFlags.NonPublic|BindingFlags.Static));
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            return report;
        }

        [Test]
        public void ReportsReadOnlyArgumentsAndMutableOutputsBySignature()
        {
            var report=Build(nameof(Aim));
            Assert.AreEqual("binding",report.apiReferences["UnityEngine.Vector3::SignedAngle(UnityEngine.Vector3&,UnityEngine.Vector3&,UnityEngine.Vector3&)->System.Single"]);
            Assert.AreEqual("binding",report.apiReferences["UnityEngine.Plane::Raycast(UnityEngine.Ray&,System.Single&)->System.Boolean"]);
        }

        [Test]
        public void ConstrainedObjectMethodsEnterTheInstalledStructBody()
        {
            var report=Build(nameof(Describe));
            Assert.IsTrue(report.emittedDeclarations.ContainsKey("UnityEngine.Vector3::ToString()->System.String"));
            Assert.IsTrue(report.emittedDeclarations.ContainsKey("UnityEngine.Rect::GetHashCode()->System.Int32"));
        }

        [TestCase(false)]
        [TestCase(true)]
        public void InterpolatedTemperatureFollowsTheInstalledEngine(bool lightingOnly)
        {
            var table=SceneCompiler.ColorTemperatureSamples(lightingOnly);
            int end=lightingOnly?20000:40000;
            Assert.AreEqual(1000,(float)table[0][0]);
            Assert.AreEqual(end,(float)table[table.Count-1][0]);
            int row=1;
            for(int k=1000;k<=end;k+=7){
                while((float)table[row][0]<k)++row;
                var a=table[row-1];
                var b=table[row];
                Assert.Greater((float)b[0],(float)a[0]);
                double t=(k-(double)a[0])/((double)b[0]-(double)a[0]);
                var expected=Mathf.CorrelatedColorTemperatureToRGB(k);
                for(int j=0;j<4;j++){
                    float actual=(float)((double)a[j+1]+t*((double)b[j+1]-(double)a[j+1]));
                    Assert.AreEqual(expected[j],actual,lightingOnly?0.001f:1e-5f,"Kelvin "+k+" channel "+j);
                }
            }
        }
    }
}
#endif
