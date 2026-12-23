// Each call also runs in an independent Unity player. The Lens gets no
// expected results. The observer records the exact UTF-16 code units.
public sealed class CensusTrial : UnityEngine.MonoBehaviour
{
    public const int Count = 31;
    public int step;
    public string label;
    public string value;
    void Update()
    {
        if (step >= Count)
            return;
        switch (step)
        {
            case 0:
                value = PolySpecs.Validation.Census.Cast.CastCases.Mixed();
                label = "CastMixed";
                break;
            case 1:
                value = PolySpecs.Validation.Census.Cast.CastCases.Scalars();
                label = "CastScalars";
                break;
            case 2:
                value = PolySpecs.Validation.Census.Cast.CastCases.Primitives();
                label = "CastPrimitives";
                break;
            case 3:
                value = PolySpecs.Validation.Census.Cast.CastCases.Fixed();
                label = "CastFixed";
                break;
            case 4:
                value = PolySpecs.Validation.Census.Cast.CastCases.Wrapped();
                label = "CastWrapped";
                break;
            case 5:
                value = PolySpecs.Validation.Census.Cast.CastCases.Refs();
                label = "CastRefs";
                break;
            case 6:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.Value();
                label = "MetadataValue";
                break;
            case 7:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.Ref();
                label = "MetadataRef";
                break;
            case 8:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.Shape();
                label = "MetadataShape";
                break;
            case 9:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.Open();
                label = "MetadataOpen";
                break;
            case 10:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.EnumType();
                label = "MetadataEnumType";
                break;
            case 11:
                value = PolySpecs.Validation.Census.Metadata.MetadataCases.Check();
                label = "MetadataCheck";
                break;
            case 12:
                value = PolySpecs.Validation.Census.Generics.GenericsCases.Call();
                label = "GenericsCall";
                break;
            case 13:
                value = PolySpecs.Validation.Census.Generics.GenericsCases.Override();
                label = "GenericsOverride";
                break;
            case 14:
                value = PolySpecs.Validation.Census.Generics.GenericsCases.Invalid();
                label = "GenericsInvalid";
                break;
            case 15:
                value = PolySpecs.Validation.Census.Construct.ConstructCases.Match();
                label = "ConstructMatch";
                break;
            case 16:
                value = PolySpecs.Validation.Census.Construct.ConstructCases.Pairing();
                label = "ConstructPairing";
                break;
            case 17:
                value = PolySpecs.Validation.Census.Resolve.ResolveCases.Select();
                label = "ResolveSelect";
                break;
            case 18:
                value = PolySpecs.Validation.Census.Resolve.ResolveCases.Props();
                label = "ResolveProps";
                break;
            case 19:
                value = PolySpecs.Validation.Census.Resolve.ResolveCases.Calls();
                label = "ResolveCalls";
                break;
            case 20:
                value = PolySpecs.Validation.Census.Delegates.DelegatesCases.Bind();
                label = "DelegatesBind";
                break;
            case 21:
                value = PolySpecs.Validation.Census.Delegates.DelegatesCases.Containers();
                label = "DelegatesContainers";
                break;
            case 22:
                value = PolySpecs.Validation.Census.WeakTable.WeakTableCases.Cache();
                label = "WeakTableCache";
                break;
            case 23:
                value = PolySpecs.Validation.Census.WeakTable.WeakTableCases.Errors();
                label = "WeakTableErrors";
                break;
            case 24:
                value = PolySpecs.Validation.Census.Allocation.AllocationCases.Objects();
                label = "AllocationObjects";
                break;
            case 25:
                value = PolySpecs.Validation.Census.Allocation.AllocationCases.Guards();
                label = "AllocationGuards";
                break;
            case 26:
                value = PolySpecs.Validation.Census.Names.NamesCases.Labels();
                label = "NamesLabels";
                break;
            case 27:
                value = PolySpecs.Validation.Census.Names.NamesCases.Control();
                label = "NamesControl";
                break;
            case 28:
                value = PolySpecs.Validation.Census.Culture.CultureCases.Languages();
                label = "CultureLanguages";
                break;
            case 29:
                value = PolySpecs.Validation.Census.Culture.CultureCases.Attributes();
                label = "CultureAttributes";
                break;
            case 30:
                value = PolySpecs.Validation.Census.Factories.FactoriesCases.Receiver();
                label = "FactoriesReceiver";
                break;
            default:
                throw new System.InvalidOperationException();
        }

        ++step;
    }
}

namespace PolySpecs.Validation.Census.Cast
{
    using System;
    using System.Collections;
    using System.Collections.Generic;
    using System.Collections.ObjectModel;

    public struct Point : IEquatable<Point>
    {
        public int X;
        public bool Equals(Point b) => X == b.X;
    }

    public enum Color : byte
    {
        None,
        Red,
        Green
    }

    public static class CastCases
    {
        static string Error(Action act)
        {
            try
            {
                act();
                return "-";
            }
            catch (Exception e)
            {
                return e.GetType().Name;
            }
        }

        public static string Mixed()
        {
            var points = new List<Point>();
            IList x = points;
            var a = new Point
            {
                X = 4
            };
            int first = x.Add(a);
            a.X = 9;
            x.Insert(1, a);
            var b = (Point)x[0];
            b.X = 42;
            string s = first + ":" + points[0].X + " " + points[1].X + " " + (x[0] is Point) + " " + x.Contains(a) + " " + x.IndexOf(a);
            x[0] = b;
            x.Remove(a);
            x.Remove("bad");
            return s + " " + x.Count + " " + points[0].X + " " + x.Contains(null) + " " + x.IndexOf("bad") + " " + Error(() => x.Add(null)) + " " + Error(() => x.Add("bad"));
        }

        public static string Scalars()
        {
            IList q = new List<int?>();
            q.Add(null);
            q.Add(7);
            q.Insert(1, 4);
            string s = q.IndexOf(null) + " " + q.Contains(7) + " " + (q[0] == null) + " " + (q[1] is int) + " " + q.Contains(4f);
            q[1] = null;
            q.Remove(null);
            return s + " " + q.Count + " " + Error(() => q[0] = "x");
        }

        public static string Primitives()
        {
            IList x = new List<float>();
            x.Add(1f);
            x.Add(2f);
            x.Add(3f);
            var s = x.Contains(1) + " " + x.IndexOf((double)1) + " " + (x[1] is float) + " " + (x[2] is int);
            object[] a = new object[3];
            x.CopyTo(a, 0);
            return s + " " + (a[0] is float) + " " + (a[1] is int) + " " + ((float)a[2]);
        }

        public static string Fixed()
        {
            var q = new[]
            {
                7,
                8
            };
            IList l = q;
            var s = l.IsFixedSize + " " + l.IsReadOnly + " " + l.Contains(null) + " " + l.IndexOf(7f) + " " + Error(() => l.Add(12)) + " " + Error(() => l[0] = null);
            s += " " + q[0] + " " + Error(() => l[1] = "x") + " " + Error(() => l.Clear());
            return s + " " + q[1];
        }

        public static string Wrapped()
        {
            var src = new List<Color>
            {
                Color.Red,
                Color.Green
            };
            IList x = src.AsReadOnly();
            var s = x.IsFixedSize + " " + x.IsReadOnly + " " + x.Contains(Color.Red) + " " + x.IndexOf(Color.Green) + " " + (x[0] is Color);
            src[0] = Color.None;
            return s + " " + x[0] + " " + Error(() => x.Add(Color.Red)) + " " + Error(() => x[1] = Color.None);
        }

        public static string Refs()
        {
            IList l = new List<string>();
            l.Add("a");
            l.Add(null);
            l.Insert(1, "b");
            IList o = new List<object>();
            o.Add(5);
            o.Add(1.5f);
            o.Add(l);
            return Error(() => l.Add(57)) + " " + l.IndexOf(57) + " " + l.Contains(null) + " " + (o[1] is float) + " " + ((IList)o[2])[1];
        }
    }
}

namespace PolySpecs.Validation.Census.Metadata
{
    using System;
    using System.Text;
    using System.Collections.Generic;
    using System.Reflection;

    public enum Mode : int
    {
        A,
        B
    }

    public static class MetadataCases
    {
        static string Bits(Type x) => x.IsByRef + " " + x.IsPointer + " " + x.IsClass + " " + x.IsValueType + " " + x.IsSealed + " " + x.IsPrimitive + " " + x.IsPublic + " " + x.IsVisible + " " + x.IsInterface + " " + x.IsAbstract + " " + x.IsGenericType + " " + x.ContainsGenericParameters + " " + x.HasElementType + " " + x.Name + " " + (int)x.Attributes + " " + (int)Type.GetTypeCode(x) + " " + x.GetInterfaces().Length;
        static string Mod(Type y)
        {
            var x = y.MakeByRefType();
            var p = y.MakePointerType();
            return Bits(x) + "/" + Bits(p) + "/" + (p.GetElementType() == y) + " " + p.MakePointerType().GetElementType().Name + " " + (p.MakeByRefType().GetElementType() == p);
        }

        public static string Value() => Mod(typeof(int));
        public static string Ref() => Mod(typeof(string));
        public static string Shape() => Mod(typeof(IList<int>));
        public static string Open() => Mod(typeof(Dictionary<, >));
        public static string EnumType() => Mod(typeof(Mode));
        public static string Check()
        {
            var l = new[]
            {
                typeof(int),
                typeof(uint),
                typeof(Mode),
                typeof(object),
                typeof(string),
                typeof(short)
            };
            var s = new StringBuilder();
            foreach (var a in l)
                foreach (var b in l)
                {
                    s.Append(a.MakePointerType().IsAssignableFrom(b.MakePointerType()) ? 1 : 0);
                    s.Append(a.MakeByRefType().IsAssignableFrom(b.MakeByRefType()) ? 1 : 0);
                    s.Append(a.IsAssignableFrom(b.MakeByRefType()) ? 1 : 0);
                }

            return s.ToString();
        }
    }
}

namespace PolySpecs.Validation.Census.Generics
{
    using System;
    using System.Reflection;

    public class Sub : Root
    {
        public override string Print<T>(T value)
        {
            return "sub:" + value;
        }
    }

    public class Root
    {
        public virtual string Print<T>(T value)
        {
            return "root:" + value;
        }

        public static T Echo<T>(T a)
        {
            return a;
        }

        public static T NonNull<T>(T a)
            where T : struct
        {
            return a;
        }

        public static B Take<A, B>(A a, B b)
        {
            return b;
        }

        public static string Echo(int a, int b)
        {
            return "pair";
        }

        public static string Product(int a)
        {
            return "product";
        }

        public static void Swap<T>(ref T a, ref T b)
        {
            var c = a;
            a = b;
            b = c;
        }
    }

    public static class GenericsCases
    {
        static void Check(bool ok, string label)
        {
            if (!ok)
                throw new Exception(label);
        }

        public static string Call()
        {
            var t = typeof(Root);
            var root = t.GetMethod("Take");
            Check(root.IsGenericMethod && root.IsGenericMethodDefinition && root.ContainsGenericParameters, "method");
            var types = root.GetGenericArguments();
            Check(types.Length == 2 && types[0].Name == "A" && types[1].Name == "B" && types[1].GenericParameterPosition == 1, "params");
            Check(types[0].FullName == null && types[0] != types[1] && types[0].IsGenericParameter && types[1] == root.ReturnType, "facts");
            var q = root.MakeGenericMethod(typeof(int), typeof(string));
            Check(q.IsGenericMethod && !q.IsGenericMethodDefinition && !q.ContainsGenericParameters, "closed");
            Check(q.GetGenericArguments()[1] == typeof(string) && q.GetGenericMethodDefinition() == root, "arguments");
            Check(q == root.MakeGenericMethod(typeof(int), typeof(string)) && q.GetParameters()[0].ParameterType == typeof(int), "cache");
            Check(q.Invoke(null, new object[] { 3, "word" }).Equals("word"), "call");
            var fn = (Func<int, string, string>)q.CreateDelegate(typeof(Func<int, string, string>));
            Check(fn(1, "hello") == "hello" && fn.Method == q, "delegate");
            return "call";
        }

        public static string Override()
        {
            var a = typeof(Root).GetMethod("Print").MakeGenericMethod(typeof(int));
            var b = typeof(Sub).GetMethod("Print").MakeGenericMethod(typeof(int));
            Check(a.GetBaseDefinition() == a && b.GetBaseDefinition() == a.GetGenericMethodDefinition(), "base");
            Check(a.Module == typeof(Root).Module && b.GetGenericMethodDefinition().DeclaringType == typeof(Sub), "mod");
            Check((string)a.Invoke(new Sub(), new object[] { 77 }) == "sub:77", "callvirt");
            var pair = new object[]
            {
                "cat",
                "dog"
            };
            typeof(Root).GetMethod("Swap").MakeGenericMethod(typeof(string)).Invoke(null, pair);
            Check((string)pair[0] == "dog" && (string)pair[1] == "cat", "swap");
            return "dispatch";
        }

        public static string Invalid()
        {
            var root = typeof(Root).GetMethod("Take");
            int n = 0;
            try
            {
                root.MakeGenericMethod(typeof(int));
            }
            catch (ArgumentException)
            {
                n++;
            }

            try
            {
                root.MakeGenericMethod(null);
            }
            catch (ArgumentNullException)
            {
                n++;
            }

            try
            {
                root.Invoke(null, new object[] { 3, "n" });
            }
            catch (ArgumentException)
            {
                n++;
            }

            try
            {
                root.Invoke(null, new object[] { null, null });
            }
            catch (InvalidOperationException)
            {
                n++;
            }

            try
            {
                root.Invoke(null, null);
            }
            catch (TargetParameterCountException)
            {
                n++;
            }

            var constrained = typeof(Root).GetMethod("NonNull");
            try
            {
                constrained.MakeGenericMethod(typeof(string));
            }
            catch (ArgumentException)
            {
                n++;
            }

            Check((int)constrained.MakeGenericMethod(typeof(int)).Invoke(null, new object[] { 9 }) == 9, "constraint");
            var p = typeof(Root).GetMethod("Product");
            try
            {
                p.GetGenericMethodDefinition();
            }
            catch (InvalidOperationException)
            {
                n++;
            }

            try
            {
                p.MakeGenericMethod(typeof(int));
            }
            catch (InvalidOperationException)
            {
                n++;
            }

            Check(n == 8 && !p.IsGenericMethod && p.GetGenericArguments().Length == 0, "throws");
            return "invalid";
        }
    }
}

namespace PolySpecs.Validation.Census.Construct
{
    using System;
    using System.Globalization;
    using System.Reflection;

    class Item
    {
        public string Label;
        public Item(string v)
        {
            Label = "string";
        }

        public Item(object v)
        {
            Label = "object";
        }

        private Item(long v)
        {
            Label = "long";
        }
    }

    class Pair
    {
        public int Id;
        public Pair(int a)
        {
            Id = a;
        }

        public Pair(long a)
        {
            Id = 101;
        }

        public Pair()
        {
            Id = 8;
        }
    }

    public static class ConstructCases
    {
        public static string Match()
        {
            var t = typeof(Item);
            var s = "";
            foreach (int x in new[]
            {
                0,
                4,
                20,
                36,
                16,
                32,
                512,
                532,
                564,
                52,
                8
            }

            )
                foreach (object a in new object[]
                {
                    1,
                    null,
                    "x"
                }

                )
                    try
                    {
                        var q = (Item)Activator.CreateInstance(t, (BindingFlags)x, null, new[] { a }, null);
                        s += q.Label[0];
                    }
                    catch (MissingMethodException)
                    {
                        s += "m";
                    }
                    catch (AmbiguousMatchException)
                    {
                        s += "a";
                    }

            return s;
        }

        public static string Pairing()
        {
            var t = typeof(Pair);
            return ((Pair)Activator.CreateInstance(t, new object[] { (byte)3 })).Id + "/" + ((Pair)Activator.CreateInstance(t, true)).Id + "/" + ((Pair)Activator.CreateInstance(t, 14)).Id;
        }
    }
}

namespace PolySpecs.Validation.Census.Resolve
{
    using System;
    using System.Globalization;
    using System.Reflection;

    class A
    {
        public virtual string Pick(object a)
        {
            return "root";
        }

        public string Pick(int a)
        {
            return "int";
        }

        public int Shared(int x)
        {
            return x;
        }

        public static string Parent()
        {
            return "base";
        }

        public virtual int Level { get; set; }

        public string this[long n]
        {
            get
            {
                return "base" + n;
            }
        }
    }

    class B : A
    {
        public override string Pick(object a)
        {
            return "object";
        }

        public string Pick(string a)
        {
            return "text";
        }

        public string Pick(long a)
        {
            return "long";
        }

        public override int Level { get; set; }

        public string this[int n]
        {
            get
            {
                return "cell" + n;
            }
        }

        public string this[string n]
        {
            get
            {
                return "id" + n;
            }
        }

        public string Cell { get; private set; }

        public B()
        {
        }

        public B(int n)
        {
            Level = n;
        }

        public static int Add(int n, long m)
        {
            return (int)(n + m);
        }

        public void Broken()
        {
            throw new FormatException();
        }
    }

    public static class ResolveCases
    {
        const BindingFlags all = BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static;
        static void Check(bool ok, string q)
        {
            if (!ok)
                throw new Exception(q);
        }

        public static string Select()
        {
            var t = typeof(B);
            object b = new B();
            Check(t.GetMethod("Pick", new[] { typeof(string) }).DeclaringType == t, "text");
            Check(t.GetMethod("Pick", new[] { typeof(int) }).DeclaringType == typeof(A), "int inherited");
            Check(t.GetMethod("Pick", all, null, CallingConventions.Any, new[] { typeof(byte) }, null).DeclaringType == typeof(A), "widen");
            Check(t.GetMethod("Pick", all | BindingFlags.ExactBinding, null, new[] { typeof(byte) }, null) == null, "exact");
            Check(t.GetMethod("Pick", new[] { typeof(Uri) }).DeclaringType == t, "object inheritance");
            Check(t.GetMethod("Shared", all | BindingFlags.DeclaredOnly) == null, "declared");
            Check(t.GetMethod("Parent", all) == null && t.GetMethod("Parent", all | BindingFlags.FlattenHierarchy) != null, "static");
            try
            {
                t.GetMethod("Pick");
                return "ambiguous";
            }
            catch (AmbiguousMatchException)
            {
            }

            Check(t.GetMethod("shared", all | BindingFlags.IgnoreCase) != null, "case");
            return "ok";
        }

        public static string Props()
        {
            var t = typeof(B);
            var b = new B();
            var prop = t.GetProperty("Item", all, null, null, new[] { typeof(byte) }, null);
            Check(prop != null && prop.DeclaringType == t && prop.PropertyType == typeof(string), "index");
            Check("cell6" == (string)prop.GetValue(b, all, null, new object[] { (byte)6 }, CultureInfo.InvariantCulture), "value");
            var key = t.GetProperty("Item", typeof(string), new[] { typeof(string) }, null);
            Check("id9" == (string)key.GetValue(b, new object[] { "9" }), "string key");
            var value = t.GetProperty("Level", all, null, typeof(int), new Type[0], null);
            Check(value != null && value.DeclaringType == t, "override");
            value.SetValue(b, (short)177, all, null, null, null);
            Check(b.Level == 177, "setter");
            var cell = t.GetProperty("Cell", all);
            cell.SetValue(b, "north", all, null, null, null);
            Check(b.Cell == "north", "private setter");
            return "ok";
        }

        public static string Calls()
        {
            var t = typeof(B);
            var ctor = t.GetConstructor(all, null, new[] { typeof(short) }, null);
            var obj = (B)ctor.Invoke(all, null, new object[] { (ushort)5 }, null);
            var add = t.GetMethod("Add", all);
            var result = add.Invoke(null, all, null, new object[] { (byte)231, 10 }, null);
            Check((int)result == 241 && obj.Level == 5, "widening");
            try
            {
                add.Invoke(null, new object[] { 1.2, 1 });
                return "narrow";
            }
            catch (ArgumentException)
            {
            }

            try
            {
                t.GetMethod("Broken").Invoke(obj, BindingFlags.DoNotWrapExceptions, null, null, null);
                return "skip";
            }
            catch (FormatException)
            {
            }

            try
            {
                t.GetMethod("Broken").Invoke(obj, null);
                return "skip2";
            }
            catch (TargetInvocationException e)
            {
                Check(e.InnerException is FormatException, "cause");
            }

            return "ok";
        }
    }
}

namespace PolySpecs.Validation.Census.Delegates
{
    using System;
    using System.Collections.Generic;
    using System.Reflection;

    public class Counter
    {
        public int n;
        public int Add(int m) => n += m;
        public static int Twice(int m) => 2 * m;
        public static string Pair(string prefix, int n) => prefix + ":" + n;
        public static string Label(object n) => n.ToString();
    }

    public static class DelegatesCases
    {
        static void Check(bool yes, string name)
        {
            if (!yes)
                throw new Exception(name);
        }

        public static string Bind()
        {
            var type = typeof(Counter);
            var self = new Counter();
            var method = type.GetMethod("Add");
            var bound = (Func<int, int>)Delegate.CreateDelegate(typeof(Func<int, int>), self, method);
            Check(bound(8) == 8 && bound(5) == 13 && bound.Target == self && bound.Method == method, "bound");
            var open = (Func<Counter, int, int>)method.CreateDelegate(typeof(Func<Counter, int, int>));
            Check(open(self, 1) == 14 && open.Target == null && open.Method == method, "open");
            var twice = (Func<int, int>)Delegate.CreateDelegate(typeof(Func<int, int>), type, "twice", true);
            Check(twice(4) == 8, "twice");
            var pair = (Func<int, string>)Delegate.CreateDelegate(typeof(Func<int, string>), "id", type.GetMethod("Pair"));
            Check(pair(4) == "id:4", "pair");
            var str = (Func<string, object>)type.GetMethod("Label").CreateDelegate(typeof(Func<string, object>));
            Check((string)str("pulse") == "pulse", "contra");
            var bad = Delegate.CreateDelegate(typeof(Action<int>), type, "Twice", false, false);
            Check(bad == null, "invalid");
            return "ok";
        }

        public static string Containers()
        {
            var key = typeof(List<int>);
            var ctor = key.GetConstructor(new[] { typeof(int) });
            var list = (List<int>)ctor.Invoke(new object[] { 8 });
            list.Add(7);
            Check(list.Capacity == 8 && list[0] == 7, "list");
            var map = (Dictionary<string, int>)Activator.CreateInstance(typeof(Dictionary<string, int>));
            map["salt"] = 8;
            var set = (HashSet<int>)Activator.CreateInstance(typeof(HashSet<int>));
            set.Add(3);
            set.Add(3);
            var queue = (Queue<int>)Activator.CreateInstance(typeof(Queue<int>));
            queue.Enqueue(18);
            var stack = (Stack<int>)Activator.CreateInstance(typeof(Stack<int>));
            stack.Push(4);
            Check(map["salt"] == 8 && queue.Dequeue() == 18 && stack.Pop() == 4 && set.Count == 1, "groups");
            return "ok";
        }
    }
}

namespace PolySpecs.Validation.Census.WeakTable
{
    using System;
    using System.Runtime.CompilerServices;

    class Key
    {
        public override bool Equals(object x)
        {
            return true;
        }

        public override int GetHashCode()
        {
            return 0;
        }
    }

    class Entry
    {
        public static int Creations;
        public int Id;
        public Entry()
        {
            Id = ++Creations;
        }
    }

    class None
    {
        public None(int x)
        {
        }
    }

    public static class WeakTableCases
    {
        static void Check(bool condition, string label)
        {
            if (!condition)
                throw new Exception(label);
        }

        public static string Cache()
        {
            var t = new ConditionalWeakTable<Key, Entry>();
            var a = new Key();
            var b = new Key();
            var row = t.GetOrCreateValue(a);
            var other = t.GetOrCreateValue(b);
            Check(row != other && row.Id + 1 == other.Id && row == t.GetOrCreateValue(a), "construct");
            int count = 0;
            Check(t.GetValue(a, k =>
            {
                count++;
                return new Entry();
            }) == row && count == 0, "once");
            Check(t.Remove(a) && !t.Remove(a) && t.TryGetValue(b, out var got) && got == other, "independent");
            Check(t.GetValue(a, k =>
            {
                count++;
                return other;
            }) == other && count == 1, "callback");
            t.AddOrUpdate(a, null);
            Check(t.TryGetValue(a, out var n) && n == null, "null");
            t.Clear();
            Check(!t.TryGetValue(b, out got) && got == null, "clear");
            return "cache";
        }

        public static string Errors()
        {
            var w = new ConditionalWeakTable<object, string>();
            var k = new object ();
            int n = 0;
            try
            {
                w.GetValue(k, x =>
                {
                    w.Add(x, "inside");
                    return "outside";
                });
            }
            catch (ArgumentException)
            {
                n++;
            }

            Check(w.TryGetValue(k, out var a) && a == "inside", "reentrant");
            try
            {
                w.GetValue(k, null);
            }
            catch (ArgumentNullException)
            {
                n++;
            }

            try
            {
                w.Add(null, "none");
            }
            catch (ArgumentNullException)
            {
                n++;
            }

            try
            {
                w.Add(k, null);
            }
            catch (ArgumentException)
            {
                n++;
            }

            var q = new ConditionalWeakTable<object, None>();
            try
            {
                q.GetOrCreateValue(k);
            }
            catch (MissingMethodException)
            {
                n++;
            }

            Check(n == 5, "errors");
            return "errors";
        }
    }
}

namespace PolySpecs.Validation.Census.Allocation
{
    using System;
    using System.Reflection;
    using System.Runtime.Serialization;

    class Item
    {
        public static int Created;
        public int Cost = 9;
        public string Text = "text";
        public Item()
        {
            Created++;
        }
    }

    public static class AllocationCases
    {
        public static string Objects()
        {
            var obj = (Item)FormatterServices.GetUninitializedObject(typeof(Item));
            var id = (int)FormatterServices.GetUninitializedObject(typeof(int));
            var list = (int[])FormatterServices.GetUninitializedObject(typeof(int[]));
            return obj.Cost + "/" + (obj.Text == null) + "/" + id + "/" + Item.Created + "/" + list.Length + "/" + (obj.GetType() == typeof(Item));
        }

        public static string Guards()
        {
            int n = 0;
            try
            {
                FormatterServices.GetUninitializedObject(null);
            }
            catch (ArgumentNullException)
            {
                n++;
            }

            try
            {
                FormatterServices.GetUninitializedObject(typeof(IDisposable));
            }
            catch (ArgumentException)
            {
                n++;
            }

            var inner = new ArgumentException("foo");
            var ex = new TargetInvocationException(inner);
            return n + "/" + (ex.InnerException == inner) + "/" + ex.GetBaseException().Message;
        }
    }
}

namespace PolySpecs.Validation.Census.Names
{
    using System;
    using System.Reflection;

    public static class NamesCases
    {
        public static string Labels()
        {
            var input = "Physics.NamesCases, Version=1.2, Culture=en-us, PublicKeyToken=88996644000AB1EF";
            var a = new AssemblyName(input);
            var b = new AssemblyName("Physics.NamesCases, Version=3.5.99");
            var c = (AssemblyName)a.Clone();
            c.Version = new Version(3, 2, 1);
            var key = c.GetPublicKeyToken();
            return a.Name + " / " + a.Version.Major + " / " + a.FullName + " / " + a.CultureInfo.Name + " / " + c.FullName + " / " + b.FullName + " / " + AssemblyName.ReferenceMatchesDefinition(b, c) + " / " + key[6];
        }

        public static string Control()
        {
            int n = 0;
            try
            {
                new AssemblyName(null);
            }
            catch (ArgumentNullException)
            {
                n++;
            }

            try
            {
                new AssemblyName("");
            }
            catch (ArgumentException)
            {
                n++;
            }

            try
            {
                new AssemblyName("name, Version=not-an-int");
            }
            catch (System.IO.FileLoadException)
            {
                n++;
            }

            var a = new AssemblyName("Kit, PublicKeyToken=null");
            var t = new AssemblyName();
            t.Name = "Kit";
            t.SetPublicKeyToken(new byte[] { 1, 2 });
            return n + " " + a.GetPublicKeyToken().Length + " " + t.FullName + " " + typeof(NamesCases).Assembly.GetName().Name;
        }
    }
}

namespace PolySpecs.Validation.Census.Culture
{
    using System;
    using System.Globalization;
    using System.Reflection;

    class ScoreAttribute : Attribute
    {
        public int Amount;
        public ScoreAttribute(int n)
        {
            Amount = n;
        }
    }

    [Score(9)]
    public static class CultureCases
    {
        public static string Languages()
        {
            string result = "";
            foreach (int flag in new[]
            {
                0,
                1,
                2,
                3,
                4,
                127
            }

            )
            {
                var langs = CultureInfo.GetCultures((CultureTypes)flag);
                int h = 150;
                foreach (var c in langs)
                {
                    if (c.IsReadOnly)
                        throw new Exception("readonly");
                    h = unchecked(h * 97 + c.LCID);
                }

                result += langs.Length + "/" + h + " ";
            }

            return result.Trim();
        }

        public static string Attributes()
        {
            Attribute a = typeof(CultureCases).GetCustomAttribute<ScoreAttribute>();
            Attribute b = new ScoreAttribute(9);
            Attribute c = new ScoreAttribute(2);
            return a.GetHashCode() + "/" + (a.TypeId == typeof(ScoreAttribute)) + "/" + a.Match(b) + "/" + a.Match(c) + "/" + a.IsDefaultAttribute();
        }
    }
}

namespace PolySpecs.Validation.Census.Factories
{
    using System;
    using System.Runtime.Serialization;

    public sealed class Converter : IFormatterConverter
    {
        readonly int offset = 20;
        public override string ToString() => "Units";
        public short ToInt16(object value) => (short)(int)value;
        public int ToInt32(object value) => (int)value + offset + 2;
        public long ToInt64(object value) => (long)(int)value;
        public object Convert(object value, Type type) => type == typeof(int) ? ToInt32(value) : throw new InvalidCastException();
        public object Convert(object value, TypeCode type) => type == TypeCode.Int32 ? ToInt32(value) : throw new InvalidCastException();
        public decimal ToDecimal(object value) => (decimal)(int)value;
        public double ToDouble(object value) => (double)(int)value;
        public float ToSingle(object value) => (float)(int)value;
        public byte ToByte(object value) => (byte)(int)value;
        public sbyte ToSByte(object value) => (sbyte)(int)value;
        public char ToChar(object value) => (char)(int)value;
        public ushort ToUInt16(object value) => (ushort)(int)value;
        public uint ToUInt32(object value) => (uint)(int)value;
        public ulong ToUInt64(object value) => (ulong)(int)value;
        public string ToString(object value) => ((int)value).ToString();
        public bool ToBoolean(object value) => (int)value != 0;
        public DateTime ToDateTime(object value) => new DateTime((int)value);
    }

    public static class FactoriesCases
    {
        public static string Receiver()
        {
            object obj = FormatterServices.GetUninitializedObject(typeof(Converter));
            IFormatterConverter converter = (IFormatterConverter)obj;
            return obj.ToString() + "/" + converter.ToInt32(14) + "/" + converter.ToBoolean(0) + "/" + converter.Convert(3, TypeCode.Int32);
        }
    }
}
