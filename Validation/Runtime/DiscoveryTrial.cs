using System;
using System.Linq;
using UnityEngine;

// Discover plugins through their ordinary managed declarations. No type in
// the search results has a direct constructor call in this scene.
public sealed class DiscoveryTrial : MonoBehaviour
{
    public int checks;
    public string summary;
    void Check(bool ok)
    {
        if (!ok) throw new InvalidOperationException("Discovery step " + checks);
        checks++;
    }

    interface ICode { int Read(int x); }
    interface IExtension { int Modify(int x); }
    interface IOptional { int Absent(int x); }
    interface IFuture { int Reserved(int x); }
    sealed class Template<T> : IOptional
    {
        public int Absent(int x) => x + 300;
    }
    abstract class Handler<T> : ICode
    {
        public abstract int Read(int x);
    }
    class First<T> : Handler<T>, IExtension
    {
        public override int Read(int x) => x * 2;
        int IExtension.Modify(int x) => Read(x) + 7;
    }
    sealed class Double : First<int> { }
    sealed class Triple : First<float>
    {
        public override int Read(int x) => x * 3;
    }
    struct Negative : ICode
    {
        public int Read(int x) => -x;
    }
    class Later<T> : IFuture
    {
        public int Reserved(int x) => x + 500;
    }
    sealed class Future : Later<char>
    {
        Future(int x) { }
    }

    static int Apply(object obj, int x)
    {
        if (obj is IOptional optional) return optional.Absent(x);
        if (obj is IFuture future) return future.Reserved(x);
        return obj is ICode code ? code.Read(x) : 0;
    }

    public void Evaluate()
    {
        var types = typeof(ICode).Assembly.GetTypes();
        Check(types.Count(t => typeof(ICode).IsAssignableFrom(t) && !t.IsAbstract && !t.ContainsGenericParameters) == 3);
        Check(types.Count(t => typeof(IOptional).IsAssignableFrom(t) && t.IsGenericTypeDefinition) == 1);
        Check(types.Count(t => typeof(IFuture).IsAssignableFrom(t) && !t.ContainsGenericParameters && !t.IsAbstract) == 1);
        Check(Apply(null, 3) == 0);
        Check(Apply(new object(), 3) == 0);
        int sum = 0, extended = 0, valueTypes = 0;
        foreach (var t in types)
        {
            if (!typeof(ICode).IsAssignableFrom(t) || t.IsAbstract || t.ContainsGenericParameters) continue;
            var obj = Activator.CreateInstance(t);
            Check(obj != null && obj.GetType() == t);
            Check(obj is ICode);
            int k = Apply(obj, 1);
            Check(k == -1 || k == 2 || k == 3);
            Check(Apply(obj, -5) == -5 * k);
            sum += k;
            if (obj is IExtension extension)
            {
                Check(extension.Modify(-4) == 7 - 4 * k);
                Check(!t.IsValueType);
                extended++;
            }
            else
            {
                Check(k == -1 && t.IsValueType);
                valueTypes++;
            }
        }
        Check(sum == 4);
        Check(extended == 2 && valueTypes == 1);
        summary = "Discovery PASS";
    }
    void Start() => Evaluate();
}
