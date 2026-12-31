#if UNITY_6000_7_OR_NEWER
using System;
using NUnit.Framework;
using PolySpecs.Editor;
using UnityEditor;
using ScriptCompiler = PolySpecs.Editor.ScriptCompiler;

namespace PolySpecs.Checks.Editor
{
    public sealed class ScriptTargetChecks
    {
        [TestCase(ScriptTarget.Active, BuildTarget.StandaloneOSX, BuildTarget.StandaloneOSX)]
        [TestCase(ScriptTarget.Active, BuildTarget.Android, BuildTarget.Android)]
        [TestCase(ScriptTarget.Linux64, BuildTarget.Android, BuildTarget.StandaloneLinux64)]
        [TestCase(ScriptTarget.Android, BuildTarget.StandaloneWindows64, BuildTarget.Android)]
        [TestCase(ScriptTarget.Android, BuildTarget.StandaloneOSX, BuildTarget.Android)]
        public void ManagedTargetUsesPlayerCompiler(ScriptTarget target, BuildTarget project, BuildTarget expected)
        {
            Assert.That(ScriptCompiler.ManagedTarget(target, project), Is.EqualTo(expected));
        }

        [Test]
        public void BuildSymbolsDoNotMutateTheProjectOrTheCaller()
        {
            var options=new PolySpecs.Editor.BuildOptions();
            CollectionAssert.IsEmpty(options.extraScriptingDefines);
            var symbols=ScriptCompiler.ParseDefines(" LOCAL_COOP ; ;HUD;LOCAL_COOP;POLYSPECS;");
            CollectionAssert.AreEqual(new[]{"POLYSPECS","POLYSPECS_STANDALONE","ENABLE_PROFILER","HUD","LOCAL_COOP"},
                ScriptCompiler.PlayerDefines(true,symbols));
            CollectionAssert.AreEqual(new[]{"LOCAL_COOP","HUD","LOCAL_COOP","POLYSPECS"},symbols);
            CollectionAssert.AreEqual(new[]{"POLYSPECS","POLYSPECS_STANDALONE"},
                ScriptCompiler.PlayerDefines(false,null));
            Assert.IsNull(ScriptCompiler.DefineError(new[]{"COOP_XR","_HUD2","GÉOMÉTRIE","UNITY_INPUT_SYSTEM"}));
        }

        [Test]
        public void RejectConfigurationOverridesAndMalformedSymbolsBeforeCompiling()
        {
            foreach(var name in new[]{null,"","  ","2D","AR GAME","A;B","HUD,DEBUG","\n@file","false","true",
                "UNITY_EDITOR","UNITY_EDITOR_OSX","UNITY_XBOXONE","UNITY_STANDALONE_WIN","UNITY_ANDROID",
                "UNITY_6000_7_OR_NEWER","ENABLE_IL2CPP","ENABLE_PROFILER","DEVELOPMENT_BUILD"}){
                var symbols=new[]{name};
                Assert.IsNotNull(ScriptCompiler.DefineError(symbols),name);
                Assert.Throws<ArgumentException>(()=>ScriptCompiler.PlayerDefines(false,symbols),name);
            }
        }

        [Test]
        public void NoSyntheticPlatformDefines()
        {
            foreach (bool profile in new[]{ false, true })
            {
                var symbols = ScriptCompiler.PlayerDefines(profile);
                Assert.That(symbols, Does.Not.Contain("UNITY_ANDROID"));
                Assert.That(symbols, Does.Not.Contain("UNITY_STANDALONE_LINUX"));
                Assert.That(symbols, Does.Not.Contain("UNITY_STANDALONE"));
            }
            Assert.That((int)ScriptTarget.Active, Is.Zero);
            Assert.That((int)ScriptTarget.Linux64, Is.EqualTo(1));
            Assert.Throws<ArgumentOutOfRangeException>(() =>
                ScriptCompiler.ManagedTarget((ScriptTarget)int.MaxValue, BuildTarget.StandaloneOSX));
        }
    }
}
#endif
