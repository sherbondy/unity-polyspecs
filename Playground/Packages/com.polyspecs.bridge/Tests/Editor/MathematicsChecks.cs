#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using Unity.Mathematics;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class MathematicsChecks
    {
        static Vector2 Pair(Vector2 x){float2 y=x;return y;}
        static Vector3 Triple(Vector3 x){float3 y=x;return y;}
        static Vector4 Quad(Vector4 x){float4 y=x;return y;}
        static Vector2Int Cell(Vector2Int x){int2 y=x;return y;}
        static Vector3Int Voxel(Vector3Int x){int3 y=x;return y;}
        static Matrix4x4 Columns(Matrix4x4 x){float4x4 y=x;return y;}
        static Quaternion Rotation(Quaternion x){quaternion y=x;return y;}

        static string Describe(float4x4 transform)
        {
            return math.inverse(transform).ToString();
        }

        static double3 Sample(ref Unity.Mathematics.Random state, double3 min, double3 max)
        {
            return state.NextDouble3(min,max);
        }

        [Test]
        public void ReachesTheInstalledMatrixInverseAndStringBodies()
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(MathematicsChecks).GetMethod(nameof(Describe),BindingFlags.NonPublic|BindingFlags.Static));
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsTrue(report.emittedDeclarations.ContainsKey("Unity.Mathematics.math::inverse(Unity.Mathematics.float4x4)->Unity.Mathematics.float4x4"));
            Assert.IsTrue(report.emittedDeclarations.ContainsKey("Unity.Mathematics.float4x4::ToString()->System.String"));
            Assert.IsFalse(compiler.UsesMathRandom);
        }

        [Test]
        public void RandomRangesRetainMutableStateWithoutMatrixSupport()
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(MathematicsChecks).GetMethod(nameof(Sample),BindingFlags.NonPublic|BindingFlags.Static));
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsTrue(compiler.UsesMathRandom);
            Assert.IsFalse(compiler.UsesAffine);
        }

        [TestCase(nameof(Pair))]
        [TestCase(nameof(Triple))]
        [TestCase(nameof(Quad))]
        [TestCase(nameof(Cell))]
        [TestCase(nameof(Voxel))]
        [TestCase(nameof(Columns))]
        [TestCase(nameof(Rotation))]
        public void BothConversionDirectionsCompileFromEngineOperators(string method)
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(MathematicsChecks).GetMethod(method,BindingFlags.NonPublic|BindingFlags.Static));
            var program=compiler.Compile();
            Assert.IsFalse(report.issues.Any(i=>i.severity=="error"),string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsTrue(compiler.UsesNumerics);
            if(method==nameof(Rotation))Assert.IsTrue(compiler.UsesRotations);
            if(method==nameof(Columns))Assert.IsTrue(compiler.UsesValues);
            if(method==nameof(Rotation)||method==nameof(Columns)||method==nameof(Cell)||method==nameof(Voxel))
                Assert.AreEqual(2,System.Text.RegularExpressions.Regex.Matches(program,"R[.]numerics[.]call").Count,program);
        }

        [Test]
        public void MathematicsHashesComeFromTheInstalledEngine()
        {
            var table=ScriptCompiler.NumericHashTable(typeof(int3),true);
            Assert.AreEqual(4,table.Count);
            var point=new int3(-8,123456789,2147483647);
            var expected=math.hashwide(point);
            for(int lane=0;lane<3;lane++){
                uint sum=(uint)table[0][lane];
                for(int i=0;i<3;i++)sum=unchecked(sum+(uint)point[i]*(uint)table[i+1][lane]);
                Assert.AreEqual(expected[lane],sum);
            }
        }
    }
}
#endif
