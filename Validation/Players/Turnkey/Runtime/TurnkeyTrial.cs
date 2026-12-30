using System;
using UnityEngine;
using System.Collections;
using System.Collections.Specialized;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Linq;
using Unity.Properties;
// One script drives both players. It records observations before the
// external verifier reads either result.
[DefaultExecutionOrder(28000)]
public sealed class TurnkeyTrial : MonoBehaviour
{
    public int count, stage, checks;
    public int[] sections = new int[12];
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

    static string path;
    static void Signal(string key){path+=key;}
    sealed class Code {
        int value;
        [CreateProperty]public int Text{get{Signal("A");return value;}set{Signal("B");this.value=value;}}
        [CreateProperty]public int Locked{get{Signal("I");return value;} }
        public int Value()=>value;
    }
    struct Power {
        int value;
        [CreateProperty]public int Digit{get{Signal("C");return value;}set{Signal("D");this.value=value;}}
        public int Read()=>value;
    }
    sealed class Store {
        Code handle=new Code();
        Power saved;
        [CreateProperty] public Code Current{get{Signal("E");return handle;} set{Signal("F");handle=value;}}
        [CreateProperty] public Power Status{get{Signal("G");return saved;} set{Signal("H");saved=value;}}
        [CreateProperty] public Power Frozen{get{Signal("J");return saved;}}
        [CreateProperty] public Code Empty{get{Signal("K");return null;}set{Signal("L");handle=value;}}
        [CreateProperty] public Code Borrowed{get{Signal("M");return handle;}}
        public int Level()=>saved.Read();
        public int Value()=>handle.Value();
    }
    void Done() {
        Note(path.Length);
        for(int i=0;i<5;i++)Note(i<path.Length?(int)path[i]:0);
        path="";End();
    }
    void Start() {
        path="";var shop=new Store();
        Check(shop.Value()==0,"start");
        var key=new PropertyPath("Current.Text");
        Note(PropertyContainer.TryGetValue(ref shop,key,out int value));Note(value);Done();
        Note(PropertyContainer.TrySetValue(ref shop,key,24));Note(shop.Value()); Done();
        Note(PropertyContainer.TryGetProperty(ref shop,key,out var prop));Note(prop.Name=="Text");Done();
        Note(PropertyContainer.TryGetProperty(ref shop,key,out var again));Note(again.Name=="Text");Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Current.Unknown",81));Note(shop.Value());Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Current.Locked",17));Note(shop.Value());Done();
        Note(PropertyContainer.TrySetValue(ref shop,key,(object)(short)17));Note(shop.Value());Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Status.Digit",65));Note(shop.Level());Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Frozen.Digit",82));Note(shop.Level());Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Empty.Text",44));Note(shop.Value());Done();
        object o=new Power();var prior=o;
        Note(PropertyContainer.TryGetValue(ref o,"Digit",out int level));Note(level);Note(ReferenceEquals(prior,o));Done();
        Note(PropertyContainer.TrySetValue(ref shop,"Borrowed.Text",108));Note(shop.Value());Done();
        complete=true;
    }
}
