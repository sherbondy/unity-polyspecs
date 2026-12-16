using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class NativeImportChecks
    {
        const string Name="fixture";
        [StructLayout(LayoutKind.Explicit)]
        struct Overlay
        {
            [FieldOffset(0)]public float a;
            [FieldOffset(0)]public int b;
        }
        [StructLayout(LayoutKind.Sequential,Pack=1,CharSet=CharSet.Unicode)]
        struct Inline
        {
            public short id;
            [MarshalAs(UnmanagedType.ByValTStr,SizeConst=6)]public string label;
            [MarshalAs(UnmanagedType.ByValArray,SizeConst=4)]public float[] data;
        }
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
        delegate float Callback(IntPtr context,ref int n);

        [DllImport(Name)]static extern uint basic(ref Inline payload,int length);
        [DllImport(Name,EntryPoint="basic")]static extern uint basicAlias(IntPtr payload,int length);
        [DllImport(Name,EntryPoint="basic")]static extern uint conflict(int payload,float length);
        [DllImport("another",EntryPoint="basic")]static extern uint reused(IntPtr payload,int length);
        [DllImport(Name)]static extern void stream(int n,[In,Out,MarshalAs(UnmanagedType.LPArray,SizeParamIndex=0)]float[] xs);
        [DllImport(Name)]static extern void fixedCount([In,Out,MarshalAs(UnmanagedType.LPArray,SizeConst=5)]float[] xs);
        [DllImport(Name)]static extern float trampoline(IntPtr key,Callback callback);
        [DllImport(Name,EntryPoint="trampoline")]static extern float alias(IntPtr context,Callback fn);
        [DllImport(Name,EntryPoint="name-with-dash")]static extern void badEntry();
        [DllImport("unknown/missing")]static extern void badPath();
        [DllImport(Name)]static extern void overlap(Overlay argument);
        [DllImport(Name)]static extern void classes(object arg);
        [DllImport(Name)]static extern void multidimensional(int[,] arg);
        [DllImport(Name)]static extern int[] returnsArray();
        [DllImport(Name,PreserveSig=false)]static extern int HRESULT();
        [DllImport(Name,CallingConvention=CallingConvention.ThisCall)]static extern int notC(int a);
        [DllImport("polyspecs_intentionally_absent")]static extern int absent();

        static MethodInfo Method(string name)=>typeof(NativeImportChecks).GetMethod(name,BindingFlags.Static|BindingFlags.NonPublic);
        [Test]
        public void LayoutAndAliases(){
            var table=new NativeImportTable();
            Assert.IsFalse(table.required);
            Assert.AreEqual(0,table.Register(Method("basic")));
            Assert.IsTrue(table.required);
            Assert.AreEqual(0,table.Register(Method("basic")));
            Assert.AreEqual(1,table.Register(Method("basicAlias")));
            var shape=table.calls[0]["args"][0]["layout"];
            Assert.AreEqual(30,(int)shape[0]);
            Assert.AreEqual(2,(int)shape[2][1][1]);
            Assert.AreEqual(14,(int)shape[2][2][1]);
            Assert.AreEqual(6,(int)shape[2][1][2]["count"]);
            Assert.AreEqual(4,(int)shape[2][2][2]["count"]);
            StringAssert.Contains("static_assert(sizeof(PSRecord0)==30",table.Generate());
            Assert.Throws<NotSupportedException>(()=>table.Register(Method("conflict")));
            Assert.Throws<NotSupportedException>(()=>table.Register(Method("reused")));
        }

        [Test]
        public void LengthMetadata(){
            var table=new NativeImportTable();
            table.Register(Method("stream"));table.Register(Method("fixedCount"));
            var a=table.calls[0]["args"][1];var b=table.calls[1]["args"][0];
            Assert.AreEqual("Single",(string)a["layout"]);
            Assert.AreEqual(0,(int)a["lengthArg"]);
            Assert.IsNull(b["lengthArg"]);
            Assert.AreEqual(5,(int)b["min"]);
        }

        [Test]
        public void DelegateAliases(){
            var table=new NativeImportTable();
            table.Register(Method("trampoline"));table.Register(Method("alias"));
            Assert.AreEqual(1,table.symbols.Count);
            Assert.AreEqual("Handle",(string)table.calls[0]["args"][1]["args"][1]["layout"]);
            StringAssert.Contains("Callback::store",table.Generate());
        }

        [TestCase("badEntry")][TestCase("badPath")][TestCase("overlap")]
        [TestCase("classes")][TestCase("multidimensional")][TestCase("returnsArray")]
        [TestCase("HRESULT")][TestCase("notC")]
        public void InvalidSignaturesAreBuildErrors(string method){
            var table=new NativeImportTable();
            Assert.Throws<NotSupportedException>(()=>table.Register(Method(method)));
            Assert.IsFalse(table.required);
        }
        [Test]
        public void MissingSourceIsABuildError(){
            var table=new NativeImportTable();
            table.Register(Method("absent"));
            var error=Assert.Throws<InvalidDataException>(()=>new NativePluginBuild(table,new PolySpecs.Editor.BuildOptions{native=true}));
            StringAssert.Contains("polyspecs_intentionally_absent",error.Message);
            var disabled=Assert.Throws<InvalidDataException>(()=>new NativePluginBuild(table,new PolySpecs.Editor.BuildOptions{native=false}));
            StringAssert.Contains("Enable the native module",disabled.Message);
        }
    }
}
