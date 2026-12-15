using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using Newtonsoft.Json;
using R=UnityEngine.Random;

// Each probe starts at the identical state. Record where it leaves the
// generator, in addition to the value, so later gameplay replays correctly.
var old=R.state;
var output=new List<object>();
try{
    Newtonsoft.Json.Linq.JObject State(R.State s)=>Newtonsoft.Json.Linq.JObject.Parse(JsonUtility.ToJson(s));
    foreach(int seed in new[]{0,1,7,-42,11,29,37,835,1337,1558,42,int.MinValue,int.MaxValue,123456789,65536,123,101021,-9816735}){
        int Seed()=>(int)typeof(R).GetProperty("seed").GetValue(null);
        R.InitState(seed);var first=R.state;
        var probes=new List<object>();
        void Probe(string key,Func<float[]> call){
            R.state=first;
            var value=call();
            probes.Add(new{key,value,state=State(R.state),last=Seed()});
        }
        float[] V2(Vector2 v)=>new[]{v.x,v.y};
        float[] V3(Vector3 v)=>new[]{v.x,v.y,v.z};
        float[] Q(Quaternion q)=>new[]{q.x,q.y,q.z,q.w};
        float[] C(Color c)=>new[]{c.r,c.g,c.b,c.a};
        Probe("value",()=>new[]{R.value});
        Probe("float",()=>new[]{R.Range(-2.25f,3.75f)});
        Probe("reverse",()=>new[]{R.Range(1.75f,-4.5f)});
        Probe("constant",()=>new[]{R.Range(2.25f,2.25f)});
        Probe("insideUnitCircle",()=>V2(R.insideUnitCircle));
        Probe("insideUnitSphere",()=>V3(R.insideUnitSphere));
        Probe("onUnitSphere",()=>V3(R.onUnitSphere));
        Probe("rotation",()=>Q(R.rotation));
        Probe("rotationUniform",()=>Q(R.rotationUniform));
        Probe("hsv",()=>C(R.ColorHSV()));
        Probe("color",()=>C(R.ColorHSV(.14f,.96f,.5f,1,.1f,1.5f,.3f,.8f)));
        R.state=first;
        var ints=new[]{R.Range(-6,13),R.Range(9,-20),R.Range(6,6),R.Range(int.MinValue,int.MaxValue),R.Range(0,int.MaxValue)};
        var final=R.state;
        R.state=first;
        var values=new float[16];
        for(int i=0;i<values.Length;i++)values[i]=R.value;
        output.Add(new{seed,first=State(first),probes,ints,final=State(final),values});
    }
    Directory.CreateDirectory("Builds");
    File.WriteAllText("Builds/random.json",JsonConvert.SerializeObject(new{unity=Application.unityVersion,output}));
    return output.Count;
}finally{R.state=old;}
