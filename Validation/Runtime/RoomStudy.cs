#if POLYSPECS_STUDY && UNITY_STANDALONE_OSX && !UNITY_EDITOR
using UnityEngine;
using System;
using System.Collections.Generic;
using System.IO;

public sealed class RoomStudy : MonoBehaviour {
 [Serializable] public class Values {
    public sbyte b; public byte y; public short z; public char c; public int i; public uint u;
    public long l; public ulong n; public float f; public double d; public string s; public bool ok;
 }
 [Serializable] public class Leaf { public int m; [SerializeReference] public Leaf next;}
 [Serializable] public class Box {
    [SerializeReference] public Leaf link;
 }
 [Serializable] public class Nested { public Box box; }
 [Serializable] public class Collection { [SerializeReference] public List<Leaf> nodes; }
 [Serializable] public class Curves {
    public AnimationCurve c;
    public Gradient g;
 }
 [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
 static void Boot(){new GameObject("Probe").AddComponent<RoomStudy>();}
 void Start(){
   var a=new List<string>();
   void Case(string k,Func<string> run){
    try{a.Add(k+" "+run());}catch(Exception e){a.Add(k+" "+e.GetType().Name);}
   }
   try{
    foreach(var x in new[]{"0","-1","-13","258","18446744073709551615","9223372036854775807","-9223372036854775808","1234.0","12.534","-2.93","3e3","2.031e-5","true","false","null","\"true\"","\"True\"","\"false\"","\"yes\"","\"-1\"","\"+17.35\"","\"3.59\"","\"56p\"","\"4e2\"","\"0\"","\" 9 \"","{}","[]","NaN","-Infinity"}){
     string raw="{\"b\":"+x+",\"y\":"+x+",\"z\":"+x+",\"c\":"+x+",\"i\":"+x+",\"u\":"+x+",\"l\":"+x+",\"n\":"+x+",\"f\":"+x+",\"d\":"+x+",\"s\":"+x+",\"ok\":"+x+"}";
     Case(x,()=>JsonUtility.ToJson(JsonUtility.FromJson<Values>(raw)));
    }
    var l=new Leaf{m=7};
    Case("simple",()=>JsonUtility.ToJson(new Box{link=l}));
    l.next=l;
    Case("loop",()=>JsonUtility.ToJson(new Box{link=l}));
    Case("list",()=>JsonUtility.ToJson(new Collection{nodes=new List<Leaf>{l,l}}));
    Case("def",()=>JsonUtility.ToJson(new Collection()));
    Case("nested",()=>JsonUtility.ToJson(new Nested{box=new Box{link=l}}));
    var cl=new Curves{c=new AnimationCurve(new Keyframe(1,2,1,-2,.1f,.2f)),g=new Gradient()};
    cl.c.preWrapMode=WrapMode.Loop;
    cl.c.postWrapMode=WrapMode.PingPong;
    cl.g.SetKeys(new[]{new GradientColorKey(new Color(.2f,.6f,1,.7f),.1f),new GradientColorKey(Color.red,.45f),new GradientColorKey(Color.blue,.97f)},new[]{new GradientAlphaKey(.4f,.2f),new GradientAlphaKey(1,.86f)});
    Case("custom",()=>JsonUtility.ToJson(cl));
    foreach(var o in new object[]{new Rect(1,2,3,4),new Vector3Int(1,2,3),new Vector2Int(1,2),new Bounds(Vector3.one,Vector3.up*4),new BoundsInt(1,2,3,4,5,6),new LayerMask{value=397},new RectInt(1,2,3,4),new Quaternion(1,2,3,4),Matrix4x4.identity,new Pose(Vector3.one,Quaternion.identity),1,2.1f,"test",new int[]{1,2},new List<int>{4}})
        Case(o.GetType().Name,()=>JsonUtility.ToJson(o));
   }finally{
    var dir=new DirectoryInfo(Application.dataPath);
    while(dir!=null&&dir.Name!="Study.app")dir=dir.Parent;
    File.WriteAllLines(Path.Combine(dir.Parent.FullName,"states.txt"),a);
    Application.Quit();
   }
 }
}
#endif
