using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Playables;
using UnityEngine.Timeline;

namespace PolySpecs.Checks
{
    public sealed class DirectorProbe : MonoBehaviour
    {
        public PlayableDirector director;
        public Animator animated;
        public GameObject item;
        public int phase;
        public List<int> observed;
        public List<float> values;
        public int played, paused, stopped, pulses;
        UnityEngine.Object motion;
        public void Pulse() => pulses++;
        void Playing(PlayableDirector d) { if (d==director) played++; }
        void Stopped(PlayableDirector d) { if (d==director) stopped++; }
        void Paused(PlayableDirector d) { if (d==director) paused++; }
        public void Start()
        {
            observed=new List<int>();values=new List<float>();
            director.played+=Playing;
            director.stopped+=Stopped;
            director.paused+=Paused;
            var asset=(TimelineAsset)director.playableAsset;
            observed.Add(asset.outputTrackCount);
            observed.Add(asset.rootTrackCount);
            foreach(var binding in director.playableAsset.outputs){
                if(binding.streamName=="Motion")motion=binding.sourceObject;
            }
            observed.Add(motion==asset.GetOutputTrack(0)?1:0);
            observed.Add(director.GetGenericBinding(motion)==animated?1:0);
            director.SetReferenceValue("anchor",item);
            observed.Add(director.GetReferenceValue("anchor",out var present)==item&&present?1:0);
            director.ClearReferenceValue("anchor");
            director.GetReferenceValue("anchor",out present);
            observed.Add(present?1:0);
        }
        public void Update()
        {
            if (phase>=36)return;
            phase++;
            var d=director;
            if(phase<17){
                d.time=(phase-1)*.125;
                d.Evaluate();
            }else{
                switch(phase)
                {
                    case 17: d.initialTime=.25;d.time=.5;d.Play();break;
                    case 18: d.Evaluate();break;
                    case 19: d.Pause();break;
                    case 20: d.time=.625;break;
                    case 21: d.Resume();break;
                    case 22: d.Evaluate();break;
                    case 23: d.playableGraph.GetRootPlayable(0).SetSpeed(2);d.playableGraph.Evaluate(.125f);break;
                    case 24: d.Stop();break;
                    case 25: d.extrapolationMode=DirectorWrapMode.Loop;d.time=1.75;d.Play();break;
                    case 26: case 27: case 28: d.playableGraph.Evaluate(.375f);break;
                    case 29: d.RebuildGraph();break;
                    case 30: d.Stop();d.ClearGenericBinding(motion);break;
                    case 31: d.SetGenericBinding(motion,animated);d.time=.375;d.Evaluate();break;
                    case 32: d.extrapolationMode=DirectorWrapMode.Hold;d.Play();d.time=1.875;d.Evaluate();break;
                    case 33: case 34: d.playableGraph.Evaluate(.4f);break;
                    case 35: d.Stop();break;
                    case 36: d.stopped-=Stopped;d.paused-=Paused;d.played-=Playing;d.Play();d.Evaluate();d.Stop();break;
                }
            }
            observed.Add((int)d.state);
            observed.Add(played);observed.Add(paused);observed.Add(stopped);
            observed.Add(item.activeSelf?1:0);
            observed.Add(d.playableGraph.IsValid()?1:0);
            observed.Add(d.GetGenericBinding(motion)==animated?1:0);
            observed.Add(pulses);
            values.Add((float)d.duration);
            values.Add((float)d.time);
            values.Add(animated.transform.localPosition.x);
        }
    }
}
