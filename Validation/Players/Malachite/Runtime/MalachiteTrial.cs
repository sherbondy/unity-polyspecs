using System;
using System.Collections.Generic;
using UnityEngine;
using System.Reflection;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class MalachiteTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[7];
    public float[] samples = new float[512];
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


    public class Counter
    {
        public int value;
        public virtual int Score(int gain) { return value += gain; }
        public void Add(int gain) { value += gain; }
        public static int Scale(int gain) { return 3 * gain; }
        public static int Award(Counter counter, int gain) { return counter.Score(gain); }
    }

    public sealed class Double : Counter
    {
        public override int Score(int gain) { return value += 2 * gain; }
    }

    void Pair(Delegate a, Delegate b)
    {
        Note(a == b);
        Note(a.Equals(b));
        Note(object.Equals(a,b));
        Note(a.GetHashCode() == b.GetHashCode());
        Note(a.Method == b.Method);
        Note(ReferenceEquals(a.Target,b.Target));
        Note(a.GetInvocationList().Length);
        Note(b.GetInvocationList().Length);
        Note(EqualityComparer<Delegate>.Default.Equals(a,b));
    }

    void Start()
    {
        var first = new Counter();
        var second = new Double();
        Action<int> a = first.Add, b = second.Add;
        var seats = new Dictionary<Action<int>, int> { { first.Add, 5 }, { second.Add, 9 } };
        Pair(a, new Action<int>(first.Add));
        Pair(a,b);
        Check(seats.TryGetValue(first.Add, out var value) && value == 5,"method group as key");
        Note(value);
        Check(seats.Remove(second.Add), "remove same target");
        Note(seats.Count);
        End();

        var both = a + b;
        var again = new Action<int>(first.Add) + second.Add;
        var reversed = b + a;
        Pair(both,again);
        Pair(both,reversed);
        var set = new HashSet<Delegate> { both, again, reversed, a };
        Note(set.Count);
        Note(set.Contains(new Action<int>(second.Add)));
        Note(set.Remove(new Action<int>(first.Add) + second.Add));
        Note(set.Count);
        Check(set.Count == 2, "multicast set");
        End();

        var mixed = both + both + a;
        mixed -= both;
        Pair(mixed,both + a);
        mixed(2);
        Note(first.value);
        Note(second.value);
        var reduced = (Action<int>)Delegate.RemoveAll(both + both + a, both);
        Pair(reduced,a);
        reduced(3);
        Note(first.value);
        Note(second.value);
        End();

        var add = typeof(Counter).GetMethod(nameof(Counter.Add));
        var direct = (Action<int>)add.CreateDelegate(typeof(Action<int>),first);
        var named = (Action<int>)Delegate.CreateDelegate(typeof(Action<int>),first,"AdD",true);
        Pair(a,direct);
        Pair(direct,named);
        Note(seats.ContainsKey(direct));
        Note(seats.ContainsKey(named));
        Note(direct.DynamicInvoke(new object[] { 4 }) == null);
        Note(first.value);
        End();

        Func<int,int> scale = Counter.Scale;
        var scaleInfo = typeof(Counter).GetMethod(nameof(Counter.Scale));
        var scale2 = (Func<int,int>)Delegate.CreateDelegate(typeof(Func<int,int>),scaleInfo);
        Pair(scale,scale2);
        Note((int)scale2.DynamicInvoke(new object[] { 7 }));
        var award = typeof(Counter).GetMethod(nameof(Counter.Award));
        var bonus = (Func<int,int>)Delegate.CreateDelegate(typeof(Func<int,int>), second, award);
        Note(bonus(2));
        Note((int)bonus.DynamicInvoke(new object[]{ 5 }));
        End();

        Func<int,int> boost = second.Score;
        var score = typeof(Counter).GetMethod(nameof(Counter.Score));
        var byBase = (Func<int,int>)score.CreateDelegate(typeof(Func<int,int>),second);
        var byOverride = (Func<int,int>)typeof(Double).GetMethod(nameof(Counter.Score)).CreateDelegate(typeof(Func<int,int>),second);
        Pair(boost,byBase);
        Pair(byBase,byOverride);
        Note(boost(3));
        Note(byBase(2));
        Note(byOverride(1));
        End();

        var shared = (Func<Counter,int,int>)score.CreateDelegate(typeof(Func<Counter,int,int>));
        Note(shared(first,4));
        Note(shared(second,5));
        Note((int)shared.DynamicInvoke(new object[] { second, 6 }));
        Note(first.value);
        Note(second.value);
        End();
        complete = true;
    }
}
