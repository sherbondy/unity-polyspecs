using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public sealed class NavCrowdChecks
    {
        [UnityTest] public IEnumerator PassAndCarve()
        {
            var old=Time.captureDeltaTime;
            var runs=new List<string>();
            foreach(var hz in new[]{30,60,90}){
                NavMeshData data=null;
                var root=new GameObject("Pass and carve");
                try{
                    Time.captureDeltaTime=1f/hz;
                    var g=CrossingSetup.Create(root,out data);
                    for(int i=0;i<hz*14&&g.stage<5;i++)yield return null;
                    var result=new []{hz,g.stage,g.spacing,g.swerve,g.detour,g.accepted?1:0,g.blocked?1:0,
                        g.opened?1:0,g.carved?1:0,g.bypassed?1:0};
                    runs.Add("["+string.Join(",",System.Array.ConvertAll(result,f=>f.ToString("R",System.Globalization.CultureInfo.InvariantCulture)))+"]");
                    Directory.CreateDirectory("Builds");
                    File.WriteAllText("Builds/nav-crossing.json","["+string.Join(",",runs)+"]");
                    Assert.AreEqual(5,g.stage,"Timed out at "+hz+" Hz");
                    Assert.IsTrue(g.accepted&&g.blocked&&g.opened&&g.carved&&g.bypassed);
                    Assert.Greater(g.spacing,.85f);
                    Assert.Greater(g.swerve,.25f);
                    Assert.Greater(g.detour,1.2f);
                }finally{
                    Time.captureDeltaTime=old;
                    Object.Destroy(root);
                    if(data)Object.Destroy(data);
                }
                yield return null;
            }
        }
    }
}
