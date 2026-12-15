using System;
using System.Linq;
using System.IO;
using System.Collections.Generic;
using UnityEngine;
using Newtonsoft.Json;

if(!Application.isBatchMode||Application.isPlaying)throw new InvalidOperationException("Use a batch editor");
var rand=new System.Random(2058);
float Rand()=>(float)(rand.NextDouble()*2-1);
Vector3 Unit()=>new Vector3(Rand(),Rand(),Rand()).normalized;
float[] V(Vector3 v)=>new[]{v.x,v.y,v.z};
float[] Q(Quaternion q)=>new[]{q.x,q.y,q.z,q.w};
var values=new List<object>();
var axes=new[]{Vector3.right,Vector3.up,Vector3.forward,Vector3.left,
    Vector3.down,Vector3.back,new Vector3(1,1,1).normalized};
for(int i=0;i<96;i++){
    var start=i<axes.Length?axes[i]:Unit();
    var axis=Vector3.Cross(start,Unit()).normalized;
    var reference=Quaternion.Euler(121*Rand(),192*Rand(),85*Rand());
    foreach(float angle in new[]{0,.001f,.01f,.02f,.035f,.05f,.055f,.06f,.065f,.07f,.075f,.078f,.079f,.08f,.081f,.082f,.083f,.084f,
        .086f,.09f,.11f,.12f,.14f,.15f,.16f,.161f,.162f,.163f,.164f,.165f,.166f,.17f,.18f,.25f,.5f,1f,20f,30f}){
        var a=start*Mathf.Pow(2f,3*Rand());
        var b=Quaternion.AngleAxis(angle,axis)*start*Mathf.Pow(2f,3*Rand());
        var r=Quaternion.AngleAxis(angle,axis)*reference;
        values.Add(new{a=V(a),b=V(b),dot=Vector3.Dot(a.normalized,b.normalized),v=Vector3.Angle(a,b),p=Q(Quaternion.FromToRotation(a,b)),
            neg=Q(Quaternion.FromToRotation(a,-b)),s=Q(reference),t=Q(r),qd=Quaternion.Dot(reference,r),
            equal=reference==r,rotation=Quaternion.Angle(reference,r)});
    }
}
Directory.CreateDirectory("Builds");
File.WriteAllText("Builds/rotation-arcs.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,values}));
return new{values.Count};
