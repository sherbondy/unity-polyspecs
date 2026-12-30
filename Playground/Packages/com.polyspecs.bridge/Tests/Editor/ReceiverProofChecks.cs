#if UNITY_6000_7_OR_NEWER
using System;
using System.Linq;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class ReceiverProofChecks
    {
        interface IProvider<T>
        {
            int Read(T value);
            int Optional(T value) => Read(value);
        }

        // There is an open provider in the assembly, but no closed one
        // is reachable until code actually constructs or discovers it.
        sealed class Provider<T> : IProvider<T>
        {
            public int Read(T value) => 21;
        }

        sealed class Entry
        {
            public IProvider<int> item;
            public IProvider<int> other;
            public IProvider<int> Current => item;
        }

        static int Early(IProvider<int> source,int n)
        {
            if(source==null)return n;
            return source.Read(n);
        }
        static int Nullable(Entry entry) => entry.item?.Read(8)??0;
        static int DefaultMethod(Entry entry) => entry.item==null?2:entry.item.Optional(7);
        static int Nested(Entry entry) => entry.item!=null?entry.item.Read(9):1;
        static int Both(IProvider<int> a,IProvider<int> b)
        {
            if(a!=null)return a.Read(1);
            if(b!=null)return b.Read(2);
            return 0;
        }
        static int Copied(Entry entry,Action callback)
        {
            var a=entry.item;
            if(a==null)return 3;
            callback();
            return a.Read(9);
        }
        static int Stored(Entry entry,Func<int> next)
        {
            if(entry.item==null)return 0;
            return entry.item.Read(next());
        }
        static int Live() => Early(new Provider<int>(),5);
        static int Direct(IProvider<int> a) => a.Read(7);
        static int Swapped(Entry entry)
        {
            if(entry.item==null)return 0;
            entry.item=entry.other;
            return entry.item.Read(6);
        }
        static int Different(Entry entry) => entry.item==null?0:entry.other.Read(3);
        static int Broken(IProvider<int> a,IProvider<int> b)
        {
            if(a!=null)a.Read(1);
            return b.Read(2);
        }
        static int Sometimes(IProvider<int> a,bool skip)
        {
            if(!skip&&a==null)return 8;
            return a.Read(9);
        }
        static int Aliased(Entry entry,Action callback)
        {
            if(entry.item==null)return 1;
            callback();
            return entry.item.Read(1);
        }
        static void Replace(ref IProvider<int> a,IProvider<int> replacement) => a=replacement;
        static int Escaped(Entry entry)
        {
            var a=entry.item;
            if(a==null)return 1;
            Replace(ref a,entry.other);
            return a.Read(9);
        }
        static int NewArgument(IProvider<int> a,IProvider<int> b)
        {
            if(a==null)return 1;
            a=b;
            return a.Read(9);
        }
        static int Delayed(IProvider<int> a,int n)
        {
            while(n-->0){
                if(a==null)return 11;
                a=null;
            }
            return a.Read(5);
        }
        static int After(Entry entry)
        {
            try { if(entry.item==null)return 0; }
            finally { entry.item=entry.other; }
            return entry.item.Read(9);
        }
        static int Getter(Entry entry) => entry.Current==null?0:entry.Current.Read(9);
        static int TwoSites(IProvider<int> a) => Early(a,1)+Direct(a);
        static Func<int,int> Address(IProvider<int> a)
        {
            if(a==null)return null;
            return a.Read;
        }
        static (BuildReport report,string program) Compile(string method)
        {
            var report=new BuildReport();
            var compiler=new ScriptCompiler(report);
            string program=null;
            compiler.CaptureTypes(()=>{
                compiler.Register(typeof(ReceiverProofChecks));
                compiler.RegisterCallback(typeof(ReceiverProofChecks).GetMethod(method,
                    BindingFlags.NonPublic|BindingFlags.Static));
                program=compiler.Compile();
            });
            return (report,program);
        }

        [TestCase(nameof(Early))]
        [TestCase(nameof(Nullable))]
        [TestCase(nameof(DefaultMethod))]
        [TestCase(nameof(Nested))]
        [TestCase(nameof(Both))]
        [TestCase(nameof(Copied))]
        [TestCase(nameof(Stored))]
        public void OptionalSourceStillChecksAndDispatchesAtRuntime(string method)
        {
            var (report,program)=Compile(method);
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.AreEqual(1,report.uninhabitedSlots.Count);
            StringAssert.Contains("R.nullCall()",program);
            StringAssert.Contains("R.method(",program);
        }

        [TestCase(nameof(Direct))]
        [TestCase(nameof(Swapped))]
        [TestCase(nameof(Different))]
        [TestCase(nameof(Broken))]
        [TestCase(nameof(Sometimes))]
        [TestCase(nameof(Aliased))]
        [TestCase(nameof(After))]
        [TestCase(nameof(Escaped))]
        [TestCase(nameof(NewArgument))]
        [TestCase(nameof(Delayed))]
        [TestCase(nameof(Getter))]
        [TestCase(nameof(TwoSites))]
        [TestCase(nameof(Address))]
        public void UnprovedReferenceStillBlocksTheBuild(string method)
        {
            var (report,_)=Compile(method);
            Assert.IsTrue(report.issues.Any(i=>i.code=="PS229"),method);
            Assert.AreEqual(0,report.uninhabitedSlots.Count);
        }

        [Test]
        public void ActualProviderWinsOverGuard()
        {
            var (report,program)=Compile(nameof(Live));
            Assert.IsFalse(report.Failed,string.Join("\n",report.issues.Select(i=>i.message)));
            Assert.AreEqual(0,report.uninhabitedSlots.Count);
            StringAssert.Contains("R.method(",program);
        }
    }
}
#endif
