using System;
using UnityEngine;
using UnityEngine.ParticleSystemJobs;
using Unity.Collections;
using Unity.Jobs;

namespace PolySpecs.Checks
{
    public sealed class ParticleJobProbe : MonoBehaviour
    {
        struct Observe : IJobParticleSystem
        {
            public NativeArray<float> capture;
            public void Execute(ParticleSystemJobData data)
            {
                capture[0] = data.count;
                for (int i=0; i<data.count; i++)
                {
                    int j = 1 + i*10;
                    capture[j] = data.positions.x[i];
                    capture[j+1] = data.velocities.y[i];
                    capture[j+2] = data.aliveTimePercent[i];
                    capture[j+3] = data.inverseStartLifetimes[i];
                    capture[j+4] = data.randomSeeds[i];
                    capture[j+5] = data.sizes.x[i];
                    capture[j+6] = data.rotations.z[i];
                    capture[j+7] = data.startColors[i].g;
                    capture[j+8] = data.customData1.z[i];
                    capture[j+9] = data.customData2.w[i];
                }
            }
        }

        struct Raise : IJobParticleSystemParallelFor
        {
            public void Execute(ParticleSystemJobData data,int index)
            {
                var p=data.positions;
                p[index]=new Vector3(p[index].x,.2f+index*.02f,0);
            }
        }

        struct Colorize : IJobParticleSystemParallelForBatch
        {
            public void Execute(ParticleSystemJobData data,int startIndex,int count)
            {
                var custom=data.customData1;
                var tint=data.startColors;
                for(int i=startIndex;i<startIndex+count;i++)
                {
                    custom[i]=new Vector4(i,2,3,4);
                    tint[i]=new Color32(25,(byte)(70+i*16),240,255);
                }
            }
        }

        public ParticleSystem source;
        [NonSerialized] public float[] facts=new float[160];
        [NonSerialized] public int used,stage,updates;
        NativeArray<float> capture;
        JobHandle pending;

        void Start()
        {
            source.Stop(true,ParticleSystemStopBehavior.StopEmittingAndClear);
            capture=new NativeArray<float>(51,Allocator.Persistent);
            var parts=new NativeArray<ParticleSystem.Particle>(5,Allocator.Temp);
            for(int i=0;i<5;i++)
            {
                parts[i]=new ParticleSystem.Particle{
                    position=new Vector3(i*.14f-.28f,0,0),
                    velocity=Vector3.zero,
                    startColor=new Color32(11,100,150,255),randomSeed=(uint)(20+i),
                    startSize=.08f,rotation=15f+i*5f,
                    startLifetime=4,remainingLifetime=3
                };
            }
            source.Play();
            source.SetParticles(parts);
            parts.Dispose();
            var initial=new System.Collections.Generic.List<Vector4>();
            for(int i=0;i<5;i++)initial.Add(new Vector4(0,0,i+1,i+5));
            source.SetCustomParticleData(initial,ParticleSystemCustomData.Custom1);
            source.SetCustomParticleData(initial,ParticleSystemCustomData.Custom2);
            stage=1;
        }

        void OnParticleUpdateJobScheduled()
        {
            updates++;
            if(stage!=1||source.particleCount!=5)return;
            var first=new Observe{capture=capture}.Schedule(source);
            var second=new Raise().Schedule(source,2,first);
            pending=new Colorize().ScheduleBatch(source,3,second);
            stage=2;
        }

        void Update()
        {
            if(stage!=2)return;
            pending.Complete();
            source.Pause();
            foreach(var x in capture)facts[used++]=x;
            capture.Dispose();
            var parts=new NativeArray<ParticleSystem.Particle>(5,Allocator.Temp);
            facts[used++]=source.GetParticles(parts);
            var custom=new System.Collections.Generic.List<Vector4>();
            facts[used++]=source.GetCustomParticleData(custom,ParticleSystemCustomData.Custom1);
            for(int i=0;i<5;i++){
                var p=parts[i];
                facts[used++]=p.position.x;
                facts[used++]=p.position.y;
                facts[used++]=p.startColor.g;
                facts[used++]=custom[i].x;
                facts[used++]=custom[i].w;
            }
            parts.Dispose();
            stage=3;
        }

        void OnDestroy(){
            pending.Complete();
            if(capture.IsCreated)capture.Dispose();
        }
    }
}
