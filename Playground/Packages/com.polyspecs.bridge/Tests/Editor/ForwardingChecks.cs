#if UNITY_6000_7_OR_NEWER
using System;
using System.IO;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using ScriptCompiler = PolySpecs.Editor.ScriptCompiler;
using UnityEditor;
using UnityEngine;

namespace PolySpecs.Checks.Editor
{
    public sealed class ForwardingChecks
    {
        const BindingFlags Hidden = BindingFlags.Instance | BindingFlags.NonPublic;
        static readonly MethodInfo Check = typeof(ScriptCompiler).GetMethod("ForwardingBody", Hidden);
        static readonly MethodInfo Select = typeof(ScriptCompiler).GetMethod("SelectEngineDirectory", Hidden);

        static bool Accepted(ScriptCompiler compiler, MethodBase method)
        {
            Assert.NotNull(method);
            return (bool)Check.Invoke(compiler, new object[] {method});
        }

        static ScriptCompiler ForPlayer()
        {
            var target = EditorUserBuildSettings.activeBuildTarget;
            var group = BuildPipeline.GetBuildTargetGroup(target);
            var backend = PlayerSettings.GetScriptingBackend(UnityEditor.Build.NamedBuildTarget.FromBuildTargetGroup(group));
            var engine = BuildPipeline.GetPlaybackEngineDirectory(target, UnityEditor.BuildOptions.None, false);
            var variant = backend == ScriptingImplementation.IL2CPP ? "il2cpp" : "mono";
            if (string.IsNullOrEmpty(engine) || !File.Exists(Path.Combine(engine, "Variations", variant, "Managed", "UnityEngine.CoreModule.dll")))
                Assert.Ignore("The selected player has no installed engine image.");
            var compiler = new ScriptCompiler(new PolySpecs.Editor.BuildReport());
            Select.Invoke(compiler, new object[] {target, backend});
            return compiler;
        }

        [Test]
        public void EditorImageOnItsOwnIsInsufficient()
        {
            var compiler = new ScriptCompiler(new PolySpecs.Editor.BuildReport());
            Assert.IsFalse(Accepted(compiler, typeof(LineRenderer).GetMethod("SetColors")));
        }

        [Test]
        public void ClosedWrappersCanUseValueTypeLocalsAndAlreadyBoundCalls()
        {
            var compiler = ForPlayer();
            Assert.IsTrue(Accepted(compiler, typeof(LineRenderer).GetMethod("SetColors")));
            // Unity stores GetActiveScene() in a Scene local and takes its
            // address before reading buildIndex or name.
            Assert.IsTrue(Accepted(compiler, typeof(Application).GetMethod("get_loadedLevel")));
            Assert.IsTrue(Accepted(compiler, typeof(Application).GetMethod("get_loadedLevelName")));
        }

        [Test]
        public void ExplicitBindingsNativeCallsAndUserMethodsCannotBecomeWrappers()
        {
            var compiler = ForPlayer();
            Assert.IsFalse(Accepted(compiler, typeof(LineRenderer).GetMethod("SetPosition")));
            Assert.IsFalse(Accepted(compiler, typeof(LineRenderer).GetMethod("get_startColor")));
            Assert.IsFalse(Accepted(compiler, typeof(ParticleSystem).GetMethod("get_main")));
            Assert.IsFalse(Accepted(compiler, typeof(ParticleSystem).GetMethod("get_startSize")));
            Assert.IsFalse(Accepted(compiler, typeof(ParticleSystem).GetMethod("set_startRotation3D")));
            Assert.IsFalse(Accepted(compiler, typeof(ParticleSystem).GetMethod(nameof(ToString), Type.EmptyTypes)));
            Assert.IsFalse(Accepted(compiler, typeof(ForwardingChecks).GetMethod(nameof(Apply))));
            Assert.IsFalse(Accepted(compiler, typeof(Vector3).GetConstructor(new[] {typeof(float),typeof(float),typeof(float)})));
        }

        [TestCase(typeof(TerrainData), false)]
        [TestCase(typeof(Material), false)]
        [TestCase(typeof(ScriptableObject), false)]
        [TestCase(typeof(GameObject), true)]
        [TestCase(typeof(Behaviour), true)]
        [TestCase(typeof(Transform), true)]
        [TestCase(typeof(UnityEngine.Object), true)]
        public void AssetCopiesDoNotRaiseTheSceneLightBudget(Type type, bool hierarchy)
        {
            var compiler = new ScriptCompiler(new PolySpecs.Editor.BuildReport());
            compiler.RecordCopy(type);
            Assert.AreEqual(hierarchy, compiler.CopiesHierarchy);
            compiler.RecordCopy(null);
            compiler.RecordCopy(typeof(Mesh));
            Assert.IsTrue(compiler.CopiesHierarchy);
        }

        public static void Apply(LineRenderer line, Color a, Color b)
        {
            line.startColor = a;
            line.endColor = b;
        }
    }
}
#endif
