using System;
using System.Collections;
using System.IO;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object = UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class JobChecks
    {
        [Serializable] class Oracle { public float[] array,particles; }

        [UnityTest] public IEnumerator ScheduledDataAndParticleDependencies()
        {
            var root=new GameObject("Work");
            var previous=Time.captureDeltaTime;
            try
            {
                Time.captureDeltaTime=1f/60;
                var ps=root.AddComponent<ParticleSystem>();
                ps.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
                var main=ps.main;main.playOnAwake=false;main.maxParticles=16;main.startSpeed=0;
                main.cullingMode=ParticleSystemCullingMode.AlwaysSimulate;
                var camera=new GameObject("Reference camera").AddComponent<Camera>();
                camera.transform.SetParent(root.transform,false);
                camera.transform.localPosition=Vector3.back*2;
                var emission=ps.emission;emission.enabled=false;
                var shape=ps.shape;shape.enabled=false;
                var a=root.AddComponent<JobProbe>();
                var b=root.AddComponent<ParticleJobProbe>();
                b.source=ps;
                for(int i=0;i<120&&b.stage!=3;i++)yield return null;
                Assert.AreEqual(104,a.used);
                Assert.AreEqual(3,b.stage,"Jobs "+b.updates+", emitter count "+ps.particleCount+", playing "+ps.isPlaying);
                Assert.AreEqual(78,b.used);
                var output=new Oracle{array=a.facts.Take(a.used).ToArray(),particles=b.facts.Take(b.used).ToArray()};
                Assert.IsTrue(output.array.Concat(output.particles).All(float.IsFinite));
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/jobs-reference.json",JsonUtility.ToJson(output));
            }
            finally
            {
                Time.captureDeltaTime=previous;
                Object.DestroyImmediate(root);
            }
        }
    }
}
