using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public sealed class YieldClockOwner : MonoBehaviour {}
    public sealed class YieldClockChecks
    {
        [Serializable] sealed class Trace
        {
            public string unity;
            public List<Scenario> cases=new List<Scenario>();
        }
        [Serializable] sealed class Scenario
        {
            public int hz;
            public float scale;
            public List<Row> samples=new List<Row>();
            public List<int> order=new List<int>();
        }
        [Serializable] sealed class Row
        {
            public float seconds;
            public List<int> resumed=new List<int>();
        }
        static IEnumerator Sample(int first,Row row,Scenario run,int id){
            var wait=new WaitForSeconds(row.seconds);
            for(int i=0;i<(row.seconds>0&&row.seconds<.11f?64:3);i++){
                yield return wait;
                row.resumed.Add(Time.frameCount-first);
                run.order.Add((Time.frameCount-first)*100+id);
            }
        }
        [UnityTest] public IEnumerator ResumeBoundaries(){
            var capture=Time.captureDeltaTime;
            var scale=Time.timeScale;
            var owner=new GameObject("Phase").AddComponent<YieldClockOwner>();
            var trace=new Trace{unity=Application.unityVersion};
            try{
                foreach(int hz in new[]{60,30,90,24}){
                    Time.timeScale=hz==24?.5f:1;
                    Time.captureDeltaTime=1f/hz;
                    yield return null;
                    var run=new Scenario{hz=hz,scale=Time.timeScale};
                    trace.cases.Add(run);
                    foreach(float seconds in new[]{0,.001f,1f/60,.02f,.03333333f,.049999997f,.05f,.099999994f,.1f,.125f,.2f,.25f,.5f,1}){
                        var row=new Row{seconds=seconds};
                        run.samples.Add(row);
                        owner.StartCoroutine(Sample(Time.frameCount,row,run,run.samples.Count-1));
                    }
                    for(int i=0;i<4*hz/Time.timeScale;i++)yield return null;
                    owner.StopAllCoroutines();
                    foreach(var row in run.samples)Assert.GreaterOrEqual(row.resumed.Count,3);
                }
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/yield-clock.json",JsonUtility.ToJson(trace,true));
            }finally{
                Time.captureDeltaTime=capture;Time.timeScale=scale;
                Object.Destroy(owner.gameObject);
            }
        }
    }
}
