#if UNITY_6000_7_OR_NEWER
using System;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class ManagedFrameChecks
    {
        static int Twice(int value) => 2*value;
        static int Ordinary(int value) => Twice(value);
        static int Lines() => new StackTrace(true).GetFrame(0).GetFileLineNumber();
        static string Method() => new StackFrame(0,true).GetMethod().Name;
        static string Current() => MethodBase.GetCurrentMethod().Name;
        static string EnvironmentTrace() => Environment.StackTrace;
        static string WithFilter()
        {
            try{throw new InvalidOperationException("test");}
            catch(Exception e) when(e.TargetSite!=null){return e.StackTrace;}
        }
        static Type FromModule() => typeof(ManagedFrameChecks).Module.ResolveType(typeof(ManagedFrameChecks).MetadataToken);
        static RuntimeTypeHandle Handle() => typeof(ManagedFrameChecks).Module.ModuleHandle.ResolveTypeHandle(typeof(ManagedFrameChecks).MetadataToken);
        static Guid Identity() => typeof(ManagedFrameChecks).Module.ModuleVersionId;
        static int Version() => typeof(ManagedFrameChecks).TypeHandle.GetModuleHandle().MDStreamVersion;
        static string Invoke(string name,out ScriptCompiler compiler)
        {
            var report=new BuildReport();
            var subject=compiler=new ScriptCompiler(report);
            string program=null;
            subject.CaptureTypes(()=>{
                subject.Register(typeof(ManagedFrameChecks));
                subject.RegisterCallback(typeof(ManagedFrameChecks).GetMethod(name,BindingFlags.NonPublic|BindingFlags.Static));
                program=subject.Compile();
            });
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            return program;
        }

        [Test]
        public void OrdinaryProgramPaysNoFrameOrModuleCost()
        {
            string program=Invoke(nameof(Ordinary),out var compiler);
            StringAssert.DoesNotContain("R.frames",program);
            Assert.IsNull(compiler.types["$frames"]);
            Assert.IsNull(compiler.types["$modules"]);
        }

        [TestCase(nameof(Lines))]
        [TestCase(nameof(Method))]
        [TestCase(nameof(Current))]
        [TestCase(nameof(WithFilter))]
        [TestCase(nameof(EnvironmentTrace))]
        public void UsesPlayerLocationsAndNoHostStack(string name)
        {
            var program=Invoke(name,out var compiler);
            StringAssert.Contains("R.frames.at(",program);
            StringAssert.DoesNotContain("new Error().stack",program);
            var frames=compiler.types["$frames"];
            Assert.AreEqual(compiler.symbols.Count,frames.Count());
            Assert.IsTrue(frames.Any(entry=>(string)entry["name"]==name));
            if(name==nameof(WithFilter))StringAssert.Contains("polyExceptionFilters",program);
        }

        [TestCase(nameof(FromModule))]
        [TestCase(nameof(Handle))]
        [TestCase(nameof(Identity))]
        [TestCase(nameof(Version))]
        public void RequestsRetainPlayerModuleFacts(string name)
        {
            var program=Invoke(name,out var compiler);
            StringAssert.DoesNotContain("R.frames.at(",program);
            var module=typeof(ManagedFrameChecks).Module;
            var key=typeof(ManagedFrameChecks).Assembly.GetName().Name;
            var entry=compiler.types["$modules"][key];
            Assert.AreEqual(module.ScopeName,(string)entry["scope"]);
            Assert.AreEqual(module.MetadataToken,(int)entry["token"]);
            Assert.AreEqual(module.MDStreamVersion,(int)entry["stream"]);
            Assert.AreEqual(module.ModuleVersionId.ToString("D"),(string)entry["version"]);
        }

        [TestCase("/Projects/Example/Assets/Scripts/Trial.cs","Trial.cs", TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(AbsoluteUnix)")]
        [TestCase(@"D:\Work\Game\Trial.cs","Trial.cs", TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(AbsoluteWindows)")]
        [TestCase("https://example.test/secret/Stage.cs?q=1#L42","Stage.cs", TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(UriWithQuery)")]
        [TestCase("../",null, TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(ParentDirectory)")]
        [TestCase("..",null, TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(ParentName)")]
        [TestCase("path/file\nname",null, TestName = nameof(FrameFileNamesDoNotExposeHostDirectories) + "(Newline)")]
        public void FrameFileNamesDoNotExposeHostDirectories(string original,string expected)
        {
            var clean=typeof(ScriptCompiler).GetMethod("FrameFilename",BindingFlags.Static|BindingFlags.NonPublic);
            Assert.AreEqual(expected,clean.Invoke(null,new object[]{original}));
        }
    }
}
#endif
