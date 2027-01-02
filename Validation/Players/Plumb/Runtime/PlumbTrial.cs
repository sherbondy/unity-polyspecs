#define UNITY_ASSERTIONS
using System;
using System.Collections.Generic;
using UnityEngine.Assertions;
using UnityEngine.Assertions.Comparers;
using UnityEngine.Assertions.Must;
using UnityEngine;

[DefaultExecutionOrder(28000)]
public sealed class PlumbTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[6];
    public float[] samples = new float[192];
    public string failure;
    public bool complete;
    void Note(int[] lanes)
    {
        if (lanes == null || lanes.Length == 0) { failure = "Missing output"; return; }
        ++checks;
        foreach (var bits in lanes)
        {
            samples[count++] = bits & 65535;
            samples[count++] = (uint)bits >> 16;
        }
    }
    void Update()
    {
        if (complete || !string.IsNullOrEmpty(failure)) return;
        switch (stage)
        {
            case 0: Note(PlumbOperations.Conditions()); break;
            case 1: Note(PlumbOperations.Numbers()); break;
            case 2: Note(PlumbOperations.Message()); break;
            case 3: Note(PlumbOperations.Integers()); break;
            case 4: Note(PlumbOperations.Predicates()); break;
            case 5: Note(PlumbOperations.Floats()); break;
        }
        sections[stage++] = count;
        complete = stage == sections.Length;
    }
}

internal static unsafe class PlumbOperations
{
    static int Flag(bool x) => x?1:0;

    static int Digest(string message)
    {
        unchecked {
            int value = message.Length;
            for (int i=0; i<message.Length; i++) value = value * 31 + message[i];
            return value;
        }
    }

    public static int[] Conditions()
    {
        Assert.IsTrue(true);
        Assert.IsFalse(false);
        Assert.IsNull<string>(null);
        Assert.IsNotNull<object>(new object(),"required");
        int a=0,b=0,c=0,d=0;
        try { Assert.IsTrue(false,"incorrect"); }
        catch(AssertionException e){a=Digest(e.Message); b=Flag(e.Message.StartsWith("incorrect"));}
        try { Assert.IsFalse(true); }
        catch(Exception e){c=Digest(e.Message);}
        try { Assert.IsNotNull<string>(null); }
        catch(AssertionException e){d=Digest(e.Message);}
        return new []{a,b,c,d};
    }

    public static int[] Numbers()
    {
        Assert.AreEqual(31,31);
        Assert.AreNotEqual("apple","pear");
        Assert.AreApproximatelyEqual(.03f,.031f,.01f);
        Assert.AreNotApproximatelyEqual(1f,3f);
        Assert.AreEqual(24,36,"same units",new Units());
        var comparer=new FloatComparer(.01f,true);
        int a=0,b=0,c=0;
        try{ Assert.AreNotEqual(17,17,"same"); }
        catch(AssertionException e){a=Digest(e.Message);}
        try{ Assert.AreEqual("abc","def"); }
        catch(AssertionException e){b=Digest(e.Message);}
        try{ Assert.AreApproximatelyEqual(.5f,.8f,.02f,"match"); }
        catch(AssertionException e){c=Digest(e.Message);}
        int f=Flag(comparer.Equals(100f,100.5f)) + 2*Flag(FloatComparer.AreEqualRelative(1f,1f,0f));
        return new []{a,b,c,f};
    }

    sealed class Units : IEqualityComparer<int>
    {
        public bool Equals(int x,int y) => x%12==y%12;
        public int GetHashCode(int x) => x%12;
    }

    public static int[] Message()
    {
        var result=new AssertionException("unexpected","turn");
        int n=Digest(result.Message);
        int b=Flag(result.Message.StartsWith("turn"));
        Exception up=result;
        return new []{n,b,Digest(up.Message),Flag(up.Message==result.Message)};
    }

    public static int[] Integers()
    {
        int i=0;
        var result=new int[18];
        Assert.AreEqual((byte)(130),(byte)(130));
        Assert.AreNotEqual((byte)(130),(byte)(237));
        Assert.AreEqual((byte)(237),(byte)(237),"equal");
        Assert.AreNotEqual((byte)(237),(byte)(130),"different");
        try{ Assert.AreNotEqual((byte)(130),(byte)(130)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((byte)(130),(byte)(237),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((sbyte)(-20),(sbyte)(-20));
        Assert.AreNotEqual((sbyte)(-20),(sbyte)(48));
        Assert.AreEqual((sbyte)(48),(sbyte)(48),"equal");
        Assert.AreNotEqual((sbyte)(48),(sbyte)(-20),"different");
        try{ Assert.AreNotEqual((sbyte)(-20),(sbyte)(-20)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((sbyte)(-20),(sbyte)(48),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((short)(-2467),(short)(-2467));
        Assert.AreNotEqual((short)(-2467),(short)(44));
        Assert.AreEqual((short)(44),(short)(44),"equal");
        Assert.AreNotEqual((short)(44),(short)(-2467),"different");
        try{ Assert.AreNotEqual((short)(-2467),(short)(-2467)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((short)(-2467),(short)(44),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((ushort)(52404),(ushort)(52404));
        Assert.AreNotEqual((ushort)(52404),(ushort)(133));
        Assert.AreEqual((ushort)(133),(ushort)(133),"equal");
        Assert.AreNotEqual((ushort)(133),(ushort)(52404),"different");
        try{ Assert.AreNotEqual((ushort)(52404),(ushort)(52404)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((ushort)(52404),(ushort)(133),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((char)(65530),(char)(65530));
        Assert.AreNotEqual((char)(65530),(char)(49210));
        Assert.AreEqual((char)(49210),(char)(49210),"equal");
        Assert.AreNotEqual((char)(49210),(char)(65530),"different");
        try{ Assert.AreNotEqual((char)(65530),(char)(65530)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((char)(65530),(char)(49210),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((int)(-16777217),(int)(-16777217));
        Assert.AreNotEqual((int)(-16777217),(int)(313));
        Assert.AreEqual((int)(313),(int)(313),"equal");
        Assert.AreNotEqual((int)(313),(int)(-16777217),"different");
        try{ Assert.AreNotEqual((int)(-16777217),(int)(-16777217)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((int)(-16777217),(int)(313),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((uint)(4294967294),(uint)(4294967294));
        Assert.AreNotEqual((uint)(4294967294),(uint)(2121));
        Assert.AreEqual((uint)(2121),(uint)(2121),"equal");
        Assert.AreNotEqual((uint)(2121),(uint)(4294967294),"different");
        try{ Assert.AreNotEqual((uint)(4294967294),(uint)(4294967294)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((uint)(4294967294),(uint)(2121),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((long)(-11990399258743126L),(long)(-11990399258743126L));
        Assert.AreNotEqual((long)(-11990399258743126L),(long)(10990399258743126L));
        Assert.AreEqual((long)(10990399258743126L),(long)(10990399258743126L),"equal");
        Assert.AreNotEqual((long)(10990399258743126L),(long)(-11990399258743126L),"different");
        try{ Assert.AreNotEqual((long)(-11990399258743126L),(long)(-11990399258743126L)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((long)(-11990399258743126L),(long)(10990399258743126L),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        Assert.AreEqual((ulong)(17990399258743126445UL),(ulong)(17990399258743126445UL));
        Assert.AreNotEqual((ulong)(17990399258743126445UL),(ulong)(14344199258743127001UL));
        Assert.AreEqual((ulong)(14344199258743127001UL),(ulong)(14344199258743127001UL),"equal");
        Assert.AreNotEqual((ulong)(14344199258743127001UL),(ulong)(17990399258743126445UL),"different");
        try{ Assert.AreNotEqual((ulong)(17990399258743126445UL),(ulong)(17990399258743126445UL)); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        try{ Assert.AreEqual((ulong)(17990399258743126445UL),(ulong)(14344199258743127001UL),"mismatch"); }
        catch(AssertionException e){result[i++]=Digest(e.Message);}
        return result;
    }

    // Test older games that still use Unity's extension syntax.
#pragma warning disable 0618
    public static int[] Predicates()
    {
        var result = new int[10];
        bool ok=true;
        const string label="different";
        ok.MustBeTrue(); ok.MustBeTrue(label);
        (!ok).MustBeFalse(); (!ok).MustBeFalse(label);
        string none=null;
        none.MustBeNull(); none.MustBeNull(label);
        label.MustNotBeNull(); label.MustNotBeNull("label");
        4.MustBeEqual(4); 4.MustBeEqual(4,label);
        4.MustNotBeEqual(5); 4.MustNotBeEqual(5,label);
        8f.MustBeApproximatelyEqual(8f); 8f.MustBeApproximatelyEqual(8f,label);
        8f.MustBeApproximatelyEqual(8.01f,.02f); 8f.MustBeApproximatelyEqual(8.01f,.02f,label);
        2f.MustNotBeApproximatelyEqual(5f); 2f.MustNotBeApproximatelyEqual(5f,label);
        2f.MustNotBeApproximatelyEqual(2.2f,.02f); 2f.MustNotBeApproximatelyEqual(2.2f,.02f,label);
        try{ ok.MustBeFalse("bad"); } catch(AssertionException e){result[0]=Digest(e.Message);}
        try{ none.MustNotBeNull("required"); } catch(AssertionException e){result[1]=Digest(e.Message);}
        try{ (3).MustNotBeEqual(3,"equal"); } catch(AssertionException e){result[2]=Digest(e.Message);}
        try{ (4).MustBeEqual(5,"five"); } catch(AssertionException e){result[3]=Digest(e.Message);}
        try{ label.MustBeNull(label); } catch(AssertionException e){result[4]=Digest(e.Message);}
        try{ 1f.MustBeApproximatelyEqual(2f); } catch(AssertionException e){result[5]=Digest(e.Message);}
        try{ 2f.MustNotBeApproximatelyEqual(2f,.1f); } catch(AssertionException e){result[6]=Digest(e.Message);}
        try{ Assert.AreNotEqual(5,17,"different",new Units()); } catch(AssertionException e){result[7]=Digest(e.Message);}
        try{ Assert.AreEqual<object>(null,"text"); } catch(AssertionException e){result[8]=Digest(e.Message);}
        try{ Assert.AreNotEqual<object>(null,null); } catch(AssertionException e){result[9]=Digest(e.Message);}
        return result;
    }

#pragma warning restore 0618
    public static int[] Floats()
    {
        var a=new FloatComparer();
        var r=new FloatComparer(true);
        var b=new FloatComparer(.03125f);
        return new []{ Flag(a.Equals(0f,0f)), Flag(a.Equals(0f,.3f)), Flag(b.Equals(.5f,.53125f)),
            Flag(r.Equals(.0005f,.00051f)), Flag(r.Equals(.0005001f,.0005f)),
            Flag(FloatComparer.AreEqualRelative(1f,1.5f,.5f)), Flag(FloatComparer.AreEqual(0f,.125f,.125f)),
            Flag(FloatComparer.AreEqualRelative(float.PositiveInfinity,float.PositiveInfinity,.001f)),
            Flag(FloatComparer.AreEqualRelative(-.001f,.001f,2f)) };
    }
}
