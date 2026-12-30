#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class DeclarationSignatureChecks
    {
        public struct Packet<T>
        {
            public Packet<T>[] Copy(ref Packet<T> value) => new[]{value};
            public U Convert<U>(Func<Packet<T>,U> converter) => converter(this);
        }

        static string Read(MethodInfo method)
        {
            var owner=new ScriptCompiler(new BuildReport());
            return (string)typeof(ScriptCompiler).GetMethod("Declaration",BindingFlags.NonPublic|BindingFlags.Instance)
                .Invoke(owner,new object[]{method});
        }

        [Test]
        public void NestedSelfReferenceKeepsTheTypeSlotRatherThanClosedArguments()
        {
            string key=typeof(Packet<>).FullName;
            Assert.AreEqual(key+"::Copy("+key+"<!0>&)->"+key+"<!0>[]",Read(typeof(Packet<float>).GetMethod("Copy")));
            string expected=key+"::Convert#1(System.Func`2<"+key+"<!0>,!!0>)->!!0";
            Assert.AreEqual(expected,Read(typeof(Packet<int>).GetMethod("Convert").MakeGenericMethod(typeof(byte))));
            Assert.AreEqual(expected,Read(typeof(Packet<>).GetMethod("Convert")));
        }

        [Test]
        public void ContinuationHasTheSameMetadataShapeInEveryInstantiation()
        {
            const string expected="System.Threading.Tasks.Task`1::ContinueWith(System.Action`2<System.Threading.Tasks.Task`1<!0>,System.Object>,System.Object,System.Threading.Tasks.TaskScheduler)->System.Threading.Tasks.Task";
            foreach(var owner in new[]{typeof(Task<int>),typeof(Task<string>)}){
                var callback=typeof(Action<,>).MakeGenericType(owner,typeof(object));
                var method=owner.GetMethods().Single(m=>m.Name=="ContinueWith"&&!m.IsGenericMethod&&
                    m.GetParameters().Select(p=>p.ParameterType).SequenceEqual(new[]{callback,typeof(object),typeof(TaskScheduler)}));
                Assert.AreEqual(expected,Read(method));
            }
        }

        [Test]
        public void GenericSelfReturnIsNeverATypeWithoutArguments()
        {
            Assert.AreEqual("System.Collections.Generic.Comparer`1::get_Default()->System.Collections.Generic.Comparer`1<!0>",
                Read(typeof(Comparer<int>).GetProperty("Default").GetGetMethod()));
            Assert.AreEqual("System.ReadOnlySpan`1::Slice(System.Int32,System.Int32)->System.ReadOnlySpan`1<!0>",
                Read(typeof(ReadOnlySpan<byte>).GetMethod("Slice",new[]{typeof(int),typeof(int)})));
        }
    }
}
#endif
