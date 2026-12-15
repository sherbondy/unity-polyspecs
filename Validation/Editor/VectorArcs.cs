using System.Collections.Generic;
using System.IO;
using UnityEngine;
using Newtonsoft.Json;

// Unity supplies all four target vectors for each input pair. Keep the
// expected outputs independent of the Lens runtime and host math libraries.
Directory.CreateDirectory("Builds");
var records=new List<object>();
var inputs=new[]{(Vector3.right,Vector3.left),(Vector3.up,Vector3.down),(Vector3.forward,-Vector3.forward),
 (Vector3.zero,Vector3.up),(Vector3.down,Vector3.zero),(Vector3.one,-Vector3.one),
 (Vector3.right,new Vector3(-3,0,0)),(Vector3.up,new Vector3(1,2,3)),
 (new Vector3(1e-7f,0,0),Vector3.down),(Vector3.right,new Vector3(1,1e-3f,0)),
 (Vector3.right,new Vector3(-1,1e-3f,0)),(Vector3.one,Vector3.one*2),
 (new Vector3(1,3,-2),new Vector3(-3,2,-4)),(Vector3.back,Vector3.left)};
foreach(var pair in inputs){
 var a=pair.Item1;var b=pair.Item2;
 foreach(float u in new[]{-.35f,0,.1f,.5f,1,1.25f,4f}){
 float[] V(Vector3 x)=>new[]{x.x,x.y,x.z};
 records.Add(new{a=V(a),b=V(b),u,clamp=V(Vector3.Slerp(a,b,u)),open=V(Vector3.SlerpUnclamped(a,b,u)),move=V(Vector3.RotateTowards(a,b,u,.3f)),negative=V(Vector3.RotateTowards(a,b,u,-.4f))});
 }}
File.WriteAllText("Builds/vectors.json",JsonConvert.SerializeObject(records));
return records.Count;
