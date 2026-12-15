#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.LowLevel;
using UnityEngine.TestTools;
using Object = UnityEngine.Object;

namespace PolySpecs.Measurements
{
    public sealed class PhysicsClockChecks
    {
        [Serializable] sealed class Record
        {
            public string unity;
            public List<Sample> data=new List<Sample>();
        }
        [Serializable] sealed class Sample
        {
            public string phase;
            public int frame;
            public double seconds, fixedSeconds;
            public float[] values;
        }
        [UnityTest]
        public IEnumerator Poses()
        {
            var previous=PlayerLoop.GetCurrentPlayerLoop();
            var interval=Time.captureDeltaTime;
            var record=new Record{unity=Application.unityVersion};
            var bodies=new List<Rigidbody>();
            try{
                Time.captureDeltaTime=1f/60;
                yield return null;
                foreach(var mode in new[]{RigidbodyInterpolation.None,RigidbodyInterpolation.Interpolate,RigidbodyInterpolation.Extrapolate}){
                    var body=new GameObject("Moving body").AddComponent<Rigidbody>();
                    body.useGravity=false;
                    body.linearVelocity=Vector3.right;
                    body.angularVelocity=Vector3.up;
                    body.interpolation=mode;
                    bodies.Add(body);
                }
                var start=Time.frameCount;
                void Add(string phase){
                    var values=new List<float>();
                    foreach(var b in bodies)values.AddRange(new[]{b.position.x,b.transform.position.x,b.rotation.y,b.transform.rotation.y});
                    record.data.Add(new Sample{phase=phase,frame=Time.frameCount-start,seconds=Time.timeAsDouble,
                        fixedSeconds=Time.fixedTimeAsDouble,values=values.ToArray()});
                }
                var loop=previous;
                var phases=new List<PlayerLoopSystem>();
                foreach(var p in previous.subSystemList){
                    string label=p.type.Name;
                    phases.Add(new PlayerLoopSystem{type=typeof(PhysicsClockChecks),updateDelegate=()=>Add(label)});
                    phases.Add(p);
                }
                loop.subSystemList=phases.ToArray();
                PlayerLoop.SetPlayerLoop(loop);
                for(int i=0;i<14;i++)yield return null;
                var samples=record.data.Where(x=>x.phase=="Update").ToArray();
                Assert.That(samples.Length,Is.GreaterThan(6));
                Assert.That(samples.Any(x=>Math.Abs(x.values[4]-x.values[5])>.001),Is.True);
                File.WriteAllText("Builds/physics-clock.json",JsonUtility.ToJson(record));
            }
            finally{
                PlayerLoop.SetPlayerLoop(previous);
                Time.captureDeltaTime=interval;
                foreach(var body in bodies)Object.Destroy(body.gameObject);
            }
        }
    }
}
#endif
