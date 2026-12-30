using System;
using UnityEngine;
using System.Collections.Generic;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class ParchmentTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[5];
    public float[] samples = new float[4096];
    public string failure;
    public bool complete;
    void Check(bool success, string reason)
    {
        checks++;
        if (!success && string.IsNullOrEmpty(failure)) failure = reason;
    }

    void Note(float x)
    {
        if (!float.IsFinite(x)) failure = "Nonfinite measurement";
        samples[count++] = x;
    }

    void Note(bool b) => Note(b ? 1f : 0f);
    void Note(Vector2 v) { Note(v.x); Note(v.y); }
    void Note(Vector3 v) { Note(v.x); Note(v.y); Note(v.z); }
    void Note(Quaternion v) { Note(v.x); Note(v.y); Note(v.z); Note(v.w); }
    void Note(Rect v) { Note(v.x); Note(v.y); Note(v.width); Note(v.height); }
    void End() => sections[stage++] = count;

    interface IOrdered<T> where T : class, IComparable<T> {}
    interface IRanked<T> where T : class, IComparable<T> {}
    interface ISeries<out T> {}
    interface IPath<T,U,V> where T : class where U : class,T where V : class,U {}
    class Bucket<T> : List<T>, ISeries<T> {}

    void Describe(Type declared)
    {
        Note(declared.IsGenericTypeDefinition);
        Note(declared.IsConstructedGenericType);
        Note(declared.ContainsGenericParameters);
        var p=declared.GetGenericArguments();
        Note(p.Length);
        foreach(var item in p){
            Note(item.IsGenericParameter);
            Note(item.GenericParameterPosition);
            Note((int)item.GenericParameterAttributes);
            Note(item.DeclaringType==declared);
            Note(item.GetGenericParameterConstraints().Length);
        }
    }

    void Start()
    {
        Describe(typeof(IOrdered<>));
        Describe(typeof(IRanked<>));
        Describe(typeof(IPath<,,>));
        Describe(typeof(Bucket<>));
        Check(typeof(Bucket<>).IsGenericTypeDefinition,"Definition"); End();

        foreach(var definition in new[]{typeof(IOrdered<>),typeof(IRanked<>)}){
            var arg=definition.GetGenericArguments()[0];
            var constraints=arg.GetGenericParameterConstraints();
            Note(arg==arg.DeclaringType.GetGenericArguments()[0]);
            Note(constraints.Length);
            Note(constraints[0].GetGenericTypeDefinition()==typeof(IComparable<>));
            Note(constraints[0].GetGenericArguments()[0]==arg);
            Note(constraints[0].IsAssignableFrom(arg));
            Note(typeof(object).IsAssignableFrom(arg));
            Check(arg.IsGenericParameter,"Recursive");
        }
        End();

        var path=typeof(IPath<,,>).GetGenericArguments();
        foreach(var target in path)
            foreach(var value in path)Note(target.IsAssignableFrom(value));
        Check(path.Length==3,"Edges"); End();

        Type[] targets={typeof(ISeries<object>),typeof(IEnumerable<string>),
            typeof(IEnumerable<object>),typeof(IList<object>),typeof(IList<string>),
            typeof(IComparable<string>),typeof(IComparable<>),typeof(List<>)};
        Type[] sources={typeof(Bucket<string>),typeof(Bucket<int>),typeof(List<object>),
            typeof(string[]),typeof(string),typeof(object),typeof(int[]),typeof(Bucket<>)};
        foreach(var target in targets)
            foreach(var value in sources)Note(target.IsAssignableFrom(value));
        Check(typeof(ISeries<object>).IsAssignableFrom(typeof(Bucket<string>)),"Bound"); End();

        foreach(var value in new[]{typeof(Bucket<string>),typeof(Bucket<int>)}){
            var arg=value.GetGenericArguments()[0];
            var definition=value.GetGenericTypeDefinition();
            Note(value.IsConstructedGenericType);
            Note(value.GetInterfaces().Length);
            Note(definition==typeof(Bucket<>));
            Note(definition.MakeGenericType(arg)==value);
            Note(value.BaseType.GetGenericArguments()[0]==arg);
            Check(definition.IsGenericTypeDefinition,"Closure");
        }
        End(); complete=true;
    }
}
