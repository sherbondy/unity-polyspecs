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
