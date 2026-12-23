#if UNITY_6000_7_OR_NEWER
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;
using D = UnityEngine.Device;

namespace PolySpecs.Checks.Editor
{
    public sealed class DeviceProfileChecks
    {
        static int Layout() => D.Screen.mainWindowDisplayInfo.width;
        static long Budget() => D.SystemInfo.maxGraphicsBufferSize;
        static string Paths() => D.Application.streamingAssetsPath + D.Application.persistentDataPath;
        static bool Active() => !D.Application.exitCancellationToken.IsCancellationRequested;
        static UnityEngine.SystemLanguage Locale() => D.Application.systemLanguage;

        static ScriptCompiler Compile(string method)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            compiler.RegisterCallback(typeof(DeviceProfileChecks).GetMethod(method,
                BindingFlags.NonPublic | BindingFlags.Static));
            compiler.Compile();
            Assert.IsFalse(report.issues.Any(i => i.severity == "error"),
                string.Join("\n",report.issues.Select(i => i.message)));
            return compiler;
        }

        [Test]
        public void DeviceAliasesBringTheSameRuntimeModules()
        {
            var layout = Compile(nameof(Layout));
            Assert.IsFalse(layout.UsesDevice);
            Assert.IsFalse(layout.UsesScheduling);
            var budget = Compile(nameof(Budget));
            Assert.IsTrue(budget.UsesHost && budget.UsesDevice && budget.UsesInt64);
            var paths = Compile(nameof(Paths));
            Assert.IsTrue(paths.UsesLocalPaths && paths.ReadsStreamingAssets);
            Assert.IsTrue(Compile(nameof(Active)).UsesScheduling);
        }

        [Test]
        public void DeviceLanguageNeedsExplicitConsent()
        {
            Assert.IsFalse(new BuildOptions().deviceLanguage);
            Assert.IsTrue(Compile(nameof(Locale)).ApplicationProperties.Contains("systemLanguage"));
            Assert.IsFalse(Compile(nameof(Layout)).ApplicationProperties.Contains("systemLanguage"));
        }
    }
}
#endif
