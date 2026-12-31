#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class OpenContractChecks
    {
        class Container<T>
        {
            [Flags] public enum Mark : long { Unknown=-1, None=0, Open=1, Ready=1, Complete=1L<<43 }
            public enum Side : ulong { Left=0, Right=1UL<<63 }
        }

        [Test]
        public void StringLiteralsPreserveCodeUnitsBeforeCrossingTheUtf8Boundary()
        {
            var utf8=new System.Text.UTF8Encoding(false,true);
            Assert.AreEqual("null",Format.Quote(null));
            Assert.AreEqual("\"かな🌊\"",Format.Quote("かな🌊"));
            Assert.IsFalse(Format.UnpairedSurrogate("🌊"));
            foreach(var pair in new[]{
                ("\uD800.",@"\ud800."),("a\uDFFFb",@"a\udfffb"),("🌊\uDBFF",@"\ud83c\udf0a\udbff"),
                ("\uD840\uD800\uDC00",@"\ud840\ud800\udc00"),("\uDE00\uD800",@"\ude00\ud800")}){
                Assert.IsTrue(Format.UnpairedSurrogate(pair.Item1));
                var source=Format.Quote(pair.Item1);
                Assert.AreEqual("\""+pair.Item2+"\"",utf8.GetString(utf8.GetBytes(source)).ToLowerInvariant());
            }
        }

        [Test]
        public void NestedEnumLiteralsKeepUnsignedOrderWithoutAnArrayOfAnOpenType()
        {
            foreach(var closed in new[]{typeof(Container<int>.Mark),typeof(Container<Guid>.Side)}){
                var definition=closed.GetGenericTypeDefinition();
                Assert.IsTrue(definition.ContainsGenericParameters);
                var raw=ScriptCompiler.EnumConstants(definition);
                var actual=ScriptCompiler.EnumConstants(closed);
                var names=Enum.GetNames(definition);
                Assert.AreEqual(names.Length,raw.Length);
                Assert.AreEqual(actual.Length,raw.Length);
                for(int i=0;i<raw.Length;i++){
                    Assert.AreEqual(Enum.GetUnderlyingType(closed),raw[i].GetType());
                    Assert.AreEqual(Convert.ToDecimal(actual[i]),Convert.ToDecimal(raw[i]));
                    Assert.AreEqual(Enum.GetName(closed,actual[i]),Enum.GetName(definition,raw[i]));
                }
            }
        }

        [Test]
        public void TypeCodesCoverScalarAndNonScalarMetadata()
        {
            var samples=new[]{typeof(object),typeof(DBNull),typeof(bool),typeof(char),typeof(sbyte),
                typeof(byte),typeof(short),typeof(ushort),typeof(int),typeof(uint),typeof(long),
                typeof(ulong),typeof(float),typeof(double),typeof(decimal),typeof(DateTime),typeof(string),
                typeof(List<>),typeof(Guid),typeof(IntPtr),typeof(void),typeof(int?),typeof(List<>).GetGenericArguments()[0],
                typeof(int).MakeByRefType(),typeof(uint).MakePointerType(),typeof(Container<int>.Side),
                typeof(Container<>.Mark)};
            foreach(var t in samples)
                Assert.AreEqual(Type.GetTypeCode(t),Format.StorageCode(t));
            Assert.AreEqual(TypeCode.Empty,Format.StorageCode(null));
        }

        interface IOrdered<T> where T : class, IComparable<T> {}
        interface ISeparate<U> where U : class, IComparable<U> {}
        interface ISource<out T> {}
        interface ISink<in T> {}
        interface IChain<T,U,V> where T : class where U : class,T where V : class,U {}
        interface IFree<T,U> where U : T {}
        class Holder<T> : List<T>, ISource<T> {}

        static bool Accepts(Type target,Type source)=>ScriptCompiler.ContractAccepts(target,source);

        [Test]
        public void AssignmentIndexPreservesContractEdges()
        {
            var set=new HashSet<Type>{
                typeof(Array),typeof(object),typeof(ValueType),typeof(ICloneable),typeof(Enum),typeof(void),
                typeof(int?).MakeArrayType(),typeof(uint).MakeArrayType(1),typeof(List<>),
                typeof(IChain<,,>),typeof(DateTime),typeof(Holder<string>),typeof(Holder<object>),
                typeof(Delegate),typeof(MulticastDelegate),typeof(IOrdered<>),typeof(ISeparate<>)
            };
            var arguments=new List<Type>{typeof(string),typeof(object),typeof(int),typeof(int?),typeof(uint),
                typeof(DayOfWeek),typeof(int[]),typeof(uint[]),typeof(ValueType),typeof(DateTime)};
            arguments.AddRange(typeof(IChain<,,>).GetGenericArguments());
            arguments.AddRange(typeof(IFree<,>).GetGenericArguments());
            arguments.AddRange(typeof(IOrdered<>).GetGenericArguments());
            arguments.AddRange(typeof(ISeparate<>).GetGenericArguments());
            foreach(var t in arguments){
                set.Add(t);
                set.Add(t.MakeArrayType());
                set.Add(t.MakeArrayType(1));
                set.Add(t.MakeArrayType(2));
                set.Add(t.MakePointerType());
                set.Add(t.MakeByRefType());
                foreach(var def in new[]{typeof(ISource<>),typeof(ISink<>),typeof(Action<>),typeof(Holder<>),
                   typeof(IEnumerable<>),typeof(IList<>),typeof(IReadOnlyList<>),typeof(ICollection<>),typeof(List<>)})
                    set.Add(def.MakeGenericType(t));
            }
            var index=new ScriptCompiler.ContractIndex(set);
            foreach(var source in set){
                var actual=new HashSet<Type>(index.Matches(source));
                foreach(var target in set)
                    if(actual.Contains(target)!=(target!=source&&Accepts(target,source)))
                        Assert.Fail(source+" as "+target);
            }
        }

        [Test]
        public void IndependentRecursiveParametersAreNotInterchangeable()
        {
            var a=typeof(IOrdered<>).GetGenericArguments()[0];
            var b=typeof(ISeparate<>).GetGenericArguments()[0];
            var x=a.GetGenericParameterConstraints()[0];
            var y=b.GetGenericParameterConstraints()[0];
            Assert.IsFalse(Accepts(a,b));
            Assert.IsFalse(Accepts(b,a));
            Assert.IsFalse(Accepts(x,y));
            Assert.IsFalse(Accepts(x,b));
            Assert.IsTrue(Accepts(x,a));
            Assert.IsTrue(Accepts(b,b));
        }

        [Test]
        public void DeclaredEdgesAreTransitiveAndDirectional()
        {
            var p=typeof(IChain<,,>).GetGenericArguments();
            Assert.IsTrue(Accepts(p[0],p[1]));
            Assert.IsTrue(Accepts(p[0],p[2]));
            Assert.IsFalse(Accepts(p[2],p[0]));
            Assert.IsFalse(Accepts(p[1],p[0]));
            Assert.IsFalse(Accepts(p[0],typeof(Holder<>)));
        }

        [Test]
        public void ConstructedBaseInterfacesDelegatesAndArraysRespectVariance()
        {
            var p=typeof(IChain<,,>).GetGenericArguments();
            Type Of(Type t,int i)=>t.MakeGenericType(p[i]);
            Assert.IsTrue(Accepts(Of(typeof(ISource<>),0),Of(typeof(Holder<>),2)));
            Assert.IsFalse(Accepts(Of(typeof(ISource<>),2),Of(typeof(Holder<>),0)));
            Assert.IsTrue(Accepts(Of(typeof(ISink<>),2),Of(typeof(ISink<>),0)));
            Assert.IsFalse(Accepts(Of(typeof(ISink<>),0),Of(typeof(ISink<>),2)));
            Assert.IsTrue(Accepts(Of(typeof(Func<>),0),Of(typeof(Func<>),2)));
            Assert.IsTrue(Accepts(Of(typeof(Action<>),2),Of(typeof(Action<>),0)));
            Assert.IsTrue(Accepts(Of(typeof(List<>),2),Of(typeof(Holder<>),2)));
            Assert.IsFalse(Accepts(Of(typeof(List<>),0),Of(typeof(Holder<>),2)));
            Assert.IsFalse(Accepts(typeof(IEnumerable<>),typeof(Holder<>)));
            Assert.IsTrue(Accepts(p[0].MakeArrayType(),p[2].MakeArrayType()));
            Assert.IsFalse(Accepts(p[2].MakeArrayType(),p[0].MakeArrayType()));
            Assert.IsFalse(Accepts(p[0].MakeArrayType(),p[2].MakeArrayType(2)));
            Assert.IsFalse(Accepts(p[0].MakeByRefType(),p[2].MakeByRefType()));
        }

        [Test]
        public void ValueArgumentsDoNotGainReferenceCovariance()
        {
            var p=typeof(IFree<,>).GetGenericArguments();
            Assert.IsTrue(Accepts(p[0],p[1]));
            Assert.IsFalse(Accepts(typeof(ISource<>).MakeGenericType(p[0]),typeof(ISource<>).MakeGenericType(p[1])));
            Assert.IsFalse(Accepts(typeof(IEnumerable<object>),typeof(List<int>)));
            Assert.IsTrue(Accepts(typeof(IEnumerable<object>),typeof(List<string>)));
            Assert.IsTrue(Accepts(typeof(int?),typeof(int)));
            Assert.IsFalse(Accepts(typeof(List<>),typeof(List<int>)));
            Assert.IsFalse(Accepts(typeof(string),null));
        }
    }
}
#endif
