// Compare XR Hands in Unity Play Mode to the generated, local SPECS program.
using System;
using System.IO;
using System.Linq;
using PolySpecs;
using PolySpecs.XR;
using PolySpecs.Checks;
using UnityEngine;
using UnityEngine.XR.Hands;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using Object=UnityEngine.Object;
if(!Application.isPlaying)throw new Exception("Enter Play Mode on Hand Trials.");
var provider=Object.FindFirstObjectByType<PolyHands>().Subsystem;
var drivers=Object.FindObjectsByType<GestureProbe>(FindObjectsSortMode.None).OrderBy(d=>(int)d.tracker.handedness).ToArray();
if(drivers.Length!=2||drivers.Any(d=>!d.profileOk))throw new Exception("Check scene and shared asset profile.");
var rows=new JArray();
int pointed=0,matched=0;
for(int index=0;index<128;index++)
{
    for(int s=1;s<=2;s++)
    {
        float t=(index+3*s)*.17f;
        float sign=s==1?-1:1;
        var wrist=new Pose(new Vector3(sign*.152f,.045f*Mathf.Sin(t),.20f+.085f*Mathf.Cos(t)),
            Quaternion.Euler(35*Mathf.Sin(.65f*t),54*Mathf.Cos(.87f*t),35*Mathf.Sin(.64f*t)));
        var raw=new JArray();var joints=new Pose[26];
        joints[0]=wrist;
        joints[1]=new Pose(wrist.position+wrist.forward*.052f,wrist.rotation);
        for(int finger=0;finger<5;finger++)
        {
            Vector3 p=new Vector3(sign*.019f*(finger-2),.002f*(finger-1),.022f);
            float swing=(.5f+.49f*Mathf.Sin(t*1.17f+finger*.35f));
            float fan=sign*(finger-2f)*(6+6*Mathf.Cos(t+finger*.07f));
            for(int j=finger==0?1:0;j<=4;j++)
            {
                if(j!=0)
                {
                    var offset=Quaternion.Euler((j-1)*swing*69,fan,0);
                    p+=offset*Vector3.forward*(j==1?.038f:j==2?.032f:.021f);
                }
                int joint=finger*5+1+j;
                joints[joint]=new Pose(wrist.position+wrist.rotation*p,wrist.rotation*Quaternion.Euler(j*swing*69,fan,0));
            }
        }
        foreach(var p in joints){raw.Add(p.position.x);raw.Add(p.position.y);raw.Add(p.position.z);raw.Add(p.rotation.x);raw.Add(p.rotation.y);raw.Add(p.rotation.z);raw.Add(p.rotation.w);}
        var slot=(SpatialSource)s;
        SpatialInput.Reset();
        SpecsHands.Submit(slot,joints);
        SpatialInput.Submit(slot,SpatialMode.Direct,new Vector2(.5f,.5f),new Ray(Vector3.zero,Vector3.forward),
            joints[10].position,joints[10].rotation,null,false,0);
        var d=drivers[s-1];int n=d.count;
        provider.TryUpdateHands(XRHandSubsystem.UpdateType.Dynamic);
        if(d.count!=n+1)throw new Exception("Expected one event for "+slot+" at "+index+" ("+d.count+" / "+n+")");
        if(d.matched)matched++;
        if(d.oriented)pointed++;
        var tip=d.tip.position;
        rows.Add(new JObject{{"slot",s},{"joints",raw},{"values",new JArray(d.values)},{"matches",d.matched},{"pose",d.oriented},
            {"tip",new JArray(tip.x,tip.y,tip.z)}});
    }
}
SpatialInput.Reset();
string file=File.ReadAllText("Builds/latest-hands.txt")+"/unity.json";
File.WriteAllText(file,rows.ToString(Formatting.None));
return new{file,matched,pointed,count=rows.Count};
