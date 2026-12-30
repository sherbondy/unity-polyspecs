#if UNITY_6000_7_OR_NEWER
using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Reflection;
using NUnit.Framework;
using PolySpecs.Editor;

namespace PolySpecs.Checks.Editor
{
    public sealed class CollectionContractChecks
    {
        struct GenericOnly
        {
            public bool Equals<T>(T other) => false;
            public int GetHashCode<T>() => 5;
        }

        struct ObjectOnly
        {
            public override bool Equals(object obj) => obj is ObjectOnly;
            public override int GetHashCode() => 47;
        }

        struct Selective<T> : IEquatable<Selective<T>>
        {
            public bool Equals(Selective<T> other) => true;
            public new int GetHashCode() => 3;
        }

        const BindingFlags Hidden=BindingFlags.NonPublic|BindingFlags.Static;
        static readonly MethodInfo Select=typeof(ScriptCompiler).GetMethod("ValueMethod",Hidden);
        static readonly MethodInfo Fallback=typeof(ScriptCompiler).GetMethod("ValueTypeDefault",Hidden);
        static readonly MethodInfo Framework=typeof(ScriptCompiler).GetMethod("FrameworkRecord",Hidden);

        [TestCase(typeof(GenericOnly),true, TestName = nameof(ConstrainedCallsCheckTheObjectSlotOnly) + "(GenericOnly)")]
        [TestCase(typeof(ObjectOnly),false, TestName = nameof(ConstrainedCallsCheckTheObjectSlotOnly) + "(ObjectOnly)")]
        [TestCase(typeof(Selective<string>),true, TestName = nameof(ConstrainedCallsCheckTheObjectSlotOnly) + "(SelectiveString)")]
        [TestCase(typeof(DayOfWeek),false, TestName = nameof(ConstrainedCallsCheckTheObjectSlotOnly) + "(DayOfWeek)")]
        [TestCase(typeof(Nullable<GenericOnly>),false, TestName = nameof(ConstrainedCallsCheckTheObjectSlotOnly) + "(NullableStruct)")]
        public void ConstrainedCallsCheckTheObjectSlotOnly(Type value,bool expected)
        {
            foreach(var name in new[]{"Equals","GetHashCode"})
                Assert.AreEqual(expected,Fallback.Invoke(null,new object[]{value,name}),name);
        }

        [Test]
        public void ObjectOverloadDoesNotBecomeTypedEquality()
        {
            var t=typeof(ObjectOnly);
            Assert.IsNull(Select.Invoke(null,new object[]{t,"Equals",new[]{t},false}));
            var method=(MethodInfo)Select.Invoke(null,new object[]{t,"Equals",new[]{typeof(object)},true});
            Assert.AreEqual(t,method.DeclaringType);
            Assert.AreEqual(typeof(object),method.GetBaseDefinition().DeclaringType);
        }

        [Test]
        public void TypedEqualityDoesNotReplaceObjectEquals()
        {
            var t=typeof(Selective<int>);
            var method=(MethodInfo)Select.Invoke(null,new object[]{t,"Equals",new[]{t},false});
            Assert.AreEqual(t,method.GetParameters()[0].ParameterType);
            Assert.IsNull(Select.Invoke(null,new object[]{t,"Equals",new[]{typeof(object)},true}));
        }

        [TestCase(typeof(ObservableCollection<string>), TestName = nameof(PlayerKeepsCollectionBodiesAndTheirNestedViews) + "(ObservableCollection)")]
        [TestCase(typeof(ReadOnlyObservableCollection<int>), TestName = nameof(PlayerKeepsCollectionBodiesAndTheirNestedViews) + "(ReadOnlyObservableCollection)")]
        [TestCase(typeof(ReadOnlyDictionary<int,double>), TestName = nameof(PlayerKeepsCollectionBodiesAndTheirNestedViews) + "(ReadOnlyDictionary)")]
        [TestCase(typeof(ReadOnlyDictionary<int,double>.KeyCollection), TestName = nameof(PlayerKeepsCollectionBodiesAndTheirNestedViews) + "(ReadOnlyKeys)")]
        [TestCase(typeof(ReadOnlyDictionary<int,double>.ValueCollection), TestName = nameof(PlayerKeepsCollectionBodiesAndTheirNestedViews) + "(ReadOnlyValues)")]
        public void PlayerKeepsCollectionBodiesAndTheirNestedViews(Type implementation)
        {
            Assert.IsTrue((bool)Framework.Invoke(null,new object[]{implementation}));
        }
    }
}
#endif
