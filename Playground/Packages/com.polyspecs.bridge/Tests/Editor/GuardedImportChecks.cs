#if UNITY_6000_7_OR_NEWER
using System;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    // These functions are compiled but never called in the Editor.
    public sealed class GuardedImportChecks
    {
        [DllImport("/__polyspecs_absent__/NativeExample.dylib")]
        static extern int External();
        [DllImport(@"C:\PolySpecsAbsent\FakeLibrary.dll")]
        static extern int DrivePath();
        [DllImport("portable_probe")]
        static extern int Portable(int x);
        [DllImport("relative/sensor")]
        static extern int Relative();

        static int Protected()
        {
            try { return External(); }
            catch (DllNotFoundException) { return 7; }
        }
        static int Helper() => External();
        static int Indirect()
        {
            try { return Helper(); }
            catch (TypeLoadException) { return 3; }
        }
        static int Windows()
        {
            try { return DrivePath(); }
            catch (Exception) { return 4; }
        }
        static int Unguarded() => External();
        static int Both() => Protected() + Unguarded();
        static int Mixed() => Indirect() + Helper();
        static int Wrong()
        {
            try { return External(); }
            catch (EntryPointNotFoundException) { return 11; }
        }
        static int Filtered(bool yes)
        {
            try { return External(); }
            catch (DllNotFoundException) when (yes) { return 3; }
        }
        static int Retries()
        {
            try { return External(); }
            catch (DllNotFoundException) { return External(); }
        }
        static int Rethrow()
        {
            try { return External(); }
            catch (Exception) { throw; }
        }
        static int ThroughDelegate()
        {
            Func<int> probe=External;
            try { return probe(); }
            catch (Exception) { return 3; }
        }
        static int NotPortable()
        {
            try { return Relative(); }
            catch (DllNotFoundException) { return -1; }
        }
        static int Linked()
        {
            try { return Portable(8); }
            catch (DllNotFoundException) { return 3; }
        }
        static (BuildReport report,ScriptCompiler compiler,string program) Compile(string method)
        {
            var report = new BuildReport();
            var compiler = new ScriptCompiler(report);
            string program=null;
            compiler.CaptureTypes(() => {
                compiler.Register(typeof(GuardedImportChecks));
                compiler.RegisterCallback(typeof(GuardedImportChecks).GetMethod(method,
                    BindingFlags.NonPublic | BindingFlags.Static));
                program=compiler.Compile();
            });
            return (report,compiler,program);
        }

        [TestCase(nameof(Protected))]
        [TestCase(nameof(Indirect))]
        [TestCase(nameof(Windows))]
        public void ManagedHandlerReceivesLoadFailure(string method)
        {
            var (report,compiler,program)=Compile(method);
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.AreEqual(1,report.issues.Count(i=>i.code=="PS521"&&i.severity=="warning"));
            Assert.IsNull(compiler.imports);
            Assert.IsTrue(report.callSites.Values.Contains("unavailable"));
            StringAssert.Contains("System.DllNotFoundException",program);
            StringAssert.DoesNotContain("NativeExample",program);
            StringAssert.DoesNotContain("PolySpecsAbsent",program);
        }

        [TestCase(nameof(Unguarded))]
        [TestCase(nameof(Both))]
        [TestCase(nameof(Mixed))]
        [TestCase(nameof(Wrong))]
        [TestCase(nameof(Filtered))]
        [TestCase(nameof(Retries))]
        [TestCase(nameof(Rethrow))]
        [TestCase(nameof(ThroughDelegate))]
        [TestCase(nameof(NotPortable))]
        public void IncompleteCoverageRemainsAnError(string method)
        {
            var (report,_,__)=Compile(method);
            Assert.IsTrue(report.issues.Any(i=>i.code=="PS210"&&i.severity=="error"),method);
            Assert.IsFalse(report.issues.Any(i=>i.code=="PS521"),method);
        }

        [Test]
        public void CatchDoesNotSubstituteForPortableNativeCode()
        {
            var (report,compiler,program)=Compile(nameof(Linked));
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.IsFalse(report.issues.Any(i=>i.code=="PS521"));
            Assert.AreEqual(1,compiler.imports.calls.Count);
            StringAssert.Contains("R.plugins.invoke(",program);
        }
    }
}
#endif
