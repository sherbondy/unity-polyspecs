// Each call also runs in an independent Unity player. The Lens gets no
// expected results. The observer records the exact UTF-16 code units.
public sealed class QuillTrial : UnityEngine.MonoBehaviour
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
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Props();
                label = "DynamicProps";
                break;
            case 1:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Calls();
                label = "DynamicCalls";
                break;
            case 2:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Dynamic();
                label = "DynamicDynamic";
                break;
            case 3:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Bad();
                label = "DynamicBad";
                break;
            case 4:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Named();
                label = "DynamicNamed";
                break;
            case 5:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Index();
                label = "DynamicIndex";
                break;
            case 6:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.MathOps();
                label = "DynamicMathOps";
                break;
            case 7:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Operators();
                label = "DynamicOperators";
                break;
            case 8:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Generic();
                label = "DynamicGeneric";
                break;
            case 9:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.RefArgs();
                label = "DynamicRefArgs";
                break;
            case 10:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Shapes();
                label = "DynamicShapes";
                break;
            case 11:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Text();
                label = "DynamicText";
                break;
            case 12:
                value = PolySpecs.Validation.Quill.Dynamic.DynamicCases.Invoke();
                label = "DynamicInvoke";
                break;
            case 13:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Loop();
                label = "ProgramsLoop";
                break;
            case 14:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Cases();
                label = "ProgramsCases";
                break;
            case 15:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Guard();
                label = "ProgramsGuard";
                break;
            case 16:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Jump();
                label = "ProgramsJump";
                break;
            case 17:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Initializers();
                label = "ProgramsInitializers";
                break;
            case 18:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Indexed();
                label = "ProgramsIndexed";
                break;
            case 19:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Refs();
                label = "ProgramsRefs";
                break;
            case 20:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Delegate();
                label = "ProgramsDelegate";
                break;
            case 21:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Nested();
                label = "ProgramsNested";
                break;
            case 22:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Matrix();
                label = "ProgramsMatrix";
                break;
            case 23:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Overflow();
                label = "ProgramsOverflow";
                break;
            case 24:
                value = PolySpecs.Validation.Quill.Programs.ProgramsCases.Nullable();
                label = "ProgramsNullable";
                break;
            case 25:
                value = PolySpecs.Validation.Quill.Rules.RulesCases.Site();
                label = "RulesSite";
                break;
            case 26:
                value = PolySpecs.Validation.Quill.Rules.RulesCases.Pick();
                label = "RulesPick";
                break;
            case 27:
                value = PolySpecs.Validation.Quill.Trees.TreesCases.Tree();
                label = "TreesTree";
                break;
            case 28:
                value = PolySpecs.Validation.Quill.Trees.TreesCases.Run();
                label = "TreesRun";
                break;
            case 29:
                value = PolySpecs.Validation.Quill.Trees.TreesCases.Capture();
                label = "TreesCapture";
                break;
            case 30:
                value = PolySpecs.Validation.Quill.Trees.TreesCases.Expando();
                label = "TreesExpando";
                break;
            default:
                throw new System.InvalidOperationException();
        }

        ++step;
    }
}

namespace PolySpecs.Validation.Quill.Dynamic
{
    using System;
    using System.Collections.Generic;
    using System.Dynamic;
    using Microsoft.CSharp.RuntimeBinder;

    public sealed class Box
    {
        public int Energy;
        public int this[int k] { get => Energy + k; set => Energy = value + k; }

        public Box()
        {
        }

        public Box(int value)
        {
            Energy = value;
        }

        public void Bump(ref int value, out int saved)
        {
            saved = Energy;
            Energy += value;
            value++;
        }

        public string Describe(int offset = 1, string prefix = "x") => prefix + (Energy + offset);
        public T Echo<T>(T value) => value;
        public static Box operator +(Box a, int k) => new Box(a.Energy + k);
        public static implicit operator int (Box a) => a.Energy;
        public string Name { get; set; }

        public int Boost(int n) => Energy * n;
        public int Boost(string s) => Energy + s.Length;
    }

    public static class DynamicCases
    {
        public static string Props()
        {
            dynamic b = new Box
            {
                Energy = 8
            };
            b.Energy += 2;
            b.Name = "Arc";
            return (string)b.Name + " " + (int)b.Energy;
        }

        public static string Calls()
        {
            dynamic b = new Box
            {
                Energy = 11
            };
            return ((int)b.Boost("Map")).ToString() + " " + (int)b.Boost(4);
        }

        public static string Dynamic()
        {
            dynamic d = new ExpandoObject();
            d.Note = "Hi";
            d.Value = 3;
            int total = 0;
            for (int i = 0; i < 4; i++)
                total += d.Value * i;
            return (string)d.Note + total;
        }

        public static string Named()
        {
            dynamic b = new Box(25);
            return b.Describe(prefix: "n") + ":" + b.Describe(4);
        }

        public static string Index()
        {
            dynamic a = new[]
            {
                7,
                9,
                12
            };
            dynamic b = new Box(11);
            a[0] = b[3];
            b[2] = a[0];
            return (int)a[0] + " " + (int)b.Energy;
        }

        public static string MathOps()
        {
            dynamic a = 10;
            dynamic b = 3;
            var q = (int)((a * b - b) / b);
            a++;
            b ^= 1;
            return q + " " + (int)a + " " + (int)b;
        }

        public static string Operators()
        {
            dynamic a = new Box(90);
            a += 5;
            return ((int)a).ToString();
        }

        public static string Generic()
        {
            dynamic a = new Box(7);
            return ((int)a.Echo<int>(8)) + " " + (string)a.Echo("yes");
        }

        public static string RefArgs()
        {
            dynamic a = new Box(7);
            int arg = 3;
            int old;
            a.Bump(ref arg, out old);
            return ((int)a.Energy) + " " + arg + " " + old;
        }

        public static string Shapes()
        {
            dynamic d = new ExpandoObject();
            var t = "";
            for (int i = 0; i < 4; i++)
            {
                if (i == 2)
                    d.New = true;
                d.X = i;
                t += (int)d.X;
            }

            return t;
        }

        public static string Text()
        {
            dynamic t = "SPECS";
            return ((int)t.Length) + " " + (string)t.Substring(1, 3);
        }

        public static string Invoke()
        {
            dynamic f = (Func<int, int>)(x => x * 3);
            return ((int)f(5)).ToString();
        }

        public static string Bad()
        {
            dynamic b = new Box();
            try
            {
                return b.NoSuchMember;
            }
            catch (RuntimeBinderException)
            {
                return "missing";
            }
        }
    }
}

namespace PolySpecs.Validation.Quill.Programs
{
    using System;
    using System.Linq.Expressions;
    using System.Collections.Generic;
    using System.Reflection;
    using E = System.Linq.Expressions.Expression;

    public sealed class Data
    {
        public int Index;
        public int Calls;
        public List<string> Names { get; set; } = new List<string>();
        public int Count { get; set; }

        public int[] A = new[]
        {
            4,
            7,
            11
        };
        public int Next()
        {
            Calls++;
            return Index++;
        }

        public int this[int k] { get => A[k]; set => A[k] = value; }

        public static int Change(ref int v)
        {
            v += 3;
            return 2 * v;
        }
    }

    public delegate int Change(ref int v);
    public static class ProgramsCases
    {
        public static string Loop()
        {
            var value = E.Variable(typeof(int), "sum");
            var i = E.Parameter(typeof(int), "i");
            var stop = E.Label(typeof(int));
            var step = E.Label();
            var b = E.Block(new[] { value }, E.Assign(value, E.Constant(0)), E.Loop(E.IfThenElse(E.LessThanOrEqual(i, E.Constant(0)), E.Break(stop, value), E.Block(E.AddAssign(value, i), E.PostDecrementAssign(i), E.Continue(step))), stop, step));
            return E.Lambda<Func<int, int>>(b, i).Compile()(12).ToString();
        }

        public static string Cases()
        {
            var p = E.Parameter(typeof(int), "p");
            var b = E.Switch(p, E.Constant("F"), E.SwitchCase(E.Constant("A"), E.Constant(3), E.Constant(5)), E.SwitchCase(E.Constant("B"), E.Constant(4)));
            var f = E.Lambda<Func<int, string>>(b, p).Compile();
            return f(3) + f(4) + f(5) + f(6);
        }

        public static string Guard()
        {
            var i = E.Variable(typeof(int), "i");
            var ex = E.Parameter(typeof(ArgumentException), "err");
            var b = E.Block(new[] { i }, E.Assign(i, E.Constant(1)), E.TryCatchFinally(E.Throw(E.New(typeof(ArgumentException)), typeof(int)), E.MultiplyAssign(i, E.Constant(3)), E.Catch(ex, E.Assign(i, E.Constant(8)), E.TypeIs(ex, typeof(ArgumentException)))), i);
            return E.Lambda<Func<int>>(b).Compile()().ToString();
        }

        public static string Jump()
        {
            var end = E.Label(typeof(string), "end");
            var body = E.Block(E.Return(end, E.Constant("ok")), E.Label(end, E.Constant("no")));
            return E.Lambda<Func<string>>(body).Compile()();
        }

        public static string Initializers()
        {
            Expression<Func<int, Data>> build = k => new Data
            {
                Index = k,
                Count = k + 4,
                Names =
                {
                    "Pen",
                    "Pad"
                },
                A = new[]
                {
                    k,
                    k + 1
                }
            };
            var d = build.Compile()(3);
            return d.Index + " " + d.Count + " " + d.Names.Count + " " + d.Names[1] + " " + d.A[0];
        }

        public static string Indexed()
        {
            var t = E.Parameter(typeof(Data), "d");
            var idx = E.Property(t, "Item", E.Call(t, "Next", Type.EmptyTypes));
            var b = E.Assign(idx, E.Add(E.Call(t, "Next", Type.EmptyTypes), E.Constant(41)));
            var set = E.Lambda<Func<Data, int>>(b, t).Compile();
            var d = new Data();
            return set(d) + " " + d.A[0] + " " + d.A[1] + " " + d.Calls;
        }

        public static string Refs()
        {
            var t = E.Parameter(typeof(Data), "d");
            var v = E.ArrayAccess(E.Field(t, "A"), E.Call(t, "Next", Type.EmptyTypes));
            var b = E.Call(typeof(Data), "Change", Type.EmptyTypes, v);
            var f = E.Lambda<Func<Data, int>>(b, t).Compile();
            var d = new Data();
            return f(d) + " " + d.A[0] + " " + d.Calls;
        }

        public static string Delegate()
        {
            Func<int, int> twice = x => x * 2;
            var p = E.Parameter(typeof(int), "k");
            var f = E.Lambda<Func<int, int>>(E.Invoke(E.Constant(twice), p), p).Compile();
            System.Delegate d = (Change)Data.Change;
            var args = new object[]
            {
                5
            };
            return f(3) + " " + d.DynamicInvoke(args) + " " + args[0];
        }

        public static string Nested()
        {
            Expression<Func<int, Func<int, int>>> f = k => x => x * k - 2;
            var g = f.Compile();
            var a = g(2);
            var b = g(3);
            return a(7) + " " + b(7) + " " + a(5);
        }

        public static string Matrix()
        {
            var p = E.Parameter(typeof(int[, ]), "m");
            var elem = E.ArrayAccess(p, E.Constant(1), E.Constant(2));
            var f = E.Lambda<Func<int[, ], int>>(E.AddAssign(elem, E.Constant(3)), p).Compile();
            var m = new int[2, 3];
            m[1, 2] = 6;
            return f(m) + " " + m[1, 2];
        }

        public static string Overflow()
        {
            Expression<Func<int, int>> f = n => checked(n + 1);
            try
            {
                return f.Compile()(int.MaxValue).ToString();
            }
            catch (OverflowException)
            {
                return "checked";
            }
        }

        public static string Nullable()
        {
            Expression<Func<int?, int?, int>> e = (a, b) => (a + b) ?? 20;
            var f = e.Compile();
            return f(null, 4) + " " + f(8, 4) + " " + f(6, null);
        }
    }
}

namespace PolySpecs.Validation.Quill.Rules
{
    using System;
    using System.Dynamic;
    using System.Collections.Generic;
    using System.Linq.Expressions;
    using System.Collections.ObjectModel;
    using System.Runtime.CompilerServices;

    public class Score : CallSiteBinder
    {
        public int binds;
        public override Expression Bind(object[] args, ReadOnlyCollection<ParameterExpression> parameters, LabelTarget destination)
        {
            binds++;
            var p = parameters[0];
            if (args[0] is int)
            {
                return Expression.IfThen(Expression.TypeIs(p, typeof(int)), Expression.Return(destination, Expression.Multiply(Expression.Convert(p, typeof(int)), Expression.Constant(2))));
            }

            if (args[0] is string)
            {
                return Expression.IfThen(Expression.TypeIs(p, typeof(string)), Expression.Return(destination, Expression.Property(Expression.Convert(p, typeof(string)), "Length")));
            }

            return Expression.IfThen(Expression.Equal(p, Expression.Constant(null)), Expression.Return(destination, Expression.Constant(-1)));
        }
    }

    public class Pick : GetMemberBinder
    {
        public Pick(string name) : base(name, false)
        {
        }

        public override DynamicMetaObject FallbackGetMember(DynamicMetaObject target, DynamicMetaObject error)
        {
            return error ?? new DynamicMetaObject(Expression.Constant("?", typeof(object)), BindingRestrictions.GetTypeRestriction(target.Expression, target.LimitType));
        }
    }

    public class RulesCases
    {
        public static string Site()
        {
            var b = new Score();
            var site = CallSite<Func<CallSite, object, int>>.Create(b);
            var a = site.Target(site, 5);
            var c = site.Target(site, "bird");
            var d = site.Target(site, null);
            var e = site.Target(site, 8);
            return a + "/" + c + "/" + d + "/" + e + "/" + b.binds + "/" + (site.Binder == b);
        }

        public static string Pick()
        {
            var site = CallSite<Func<CallSite, object, object>>.Create(new Pick("armor"));
            var o = new ExpandoObject();
            var d = (IDictionary<string, object>)o;
            var before = site.Target(site, o);
            d.Add("armor", 18);
            var after = site.Target(site, o);
            d["armor"] = 23;
            var changed = site.Target(site, o);
            d.Remove("armor");
            return before + "/" + after + "/" + changed + "/" + site.Target(site, o);
        }
    }
}

namespace PolySpecs.Validation.Quill.Trees
{
    using System;
    using System.Linq;
    using System.Linq.Expressions;
    using System.Collections.Generic;
    using System.Dynamic;

    public class Roster
    {
        public float Height;
        public string Name { get; set; }

        public int Adjust(int start) => start + (int)Height;
    }

    public class TreesCases
    {
        public static string Tree()
        {
            Expression<Func<Roster, float>> l = v => v.Height;
            var m = (MemberExpression)l.Body;
            return l.Body.NodeType + "/" + m.Member.Name + "/" + l.Parameters[0].Name + "/" + l.Body.Type.Name;
        }

        public static string Run()
        {
            Expression<Func<Roster, int, int>> score = (v, i) => v.Height > 0 ? v.Adjust(i * 12) + v.Name.Length : -1;
            var fn = score.Compile();
            return fn(new Roster { Name = "World", Height = 2 }, 5) + "/" + fn(new Roster { }, 2);
        }

        public static string Capture()
        {
            int life = 3;
            Expression<Func<int, int>> change = hits => Math.Max(0, life - hits);
            var fn = change.Compile();
            life += 3;
            return fn(1) + "/" + fn(2) + "/" + fn(7);
        }

        public static string Expando()
        {
            var obj = new ExpandoObject();
            var d = (IDictionary<string, object>)obj;
            d.Add("speed", 1);
            d["weather"] = "rain";
            d["speed"] = 2;
            var b = d.Remove("weather");
            return d.Count + "/" + d["speed"] + "/" + b;
        }
    }
}
