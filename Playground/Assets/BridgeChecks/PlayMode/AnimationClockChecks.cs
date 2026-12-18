#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    // Fixed capture deltas let the player advance real Animation components.
    // Do not call Animation.Sample in place of a player update here.
    public sealed class AnimationClockChecks
    {
        [Serializable] public class Run
        {
            public string label;
            public float dt;
            public List<Frame> frames=new List<Frame>();
        }
        [Serializable] public class Frame
        {
            public bool playing;
            public float x;
            public List<Slot> active=new List<Slot>();
        }
        [Serializable] public class Slot
        {
            public string clip;
            public bool queued;
            public float time,weight,speed;
        }
        [Serializable] public class Capture
        {
            public string unity;
            public List<Run> runs=new List<Run>();
        }

        [UnityTest] public IEnumerator RecordClocks()
        {
            var data=new Capture{unity=Application.unityVersion};
            yield return Record(data,.125f,8,new[]{
                "once","loop","ping","overshoot","pause","start","reverse",
                "zero","quick","blend","long","empty","playNow","idleCross",
                "complete","late","wait","lateLoop","ready","instant","backwards",
                "fadeNearEnd","chain","crosschain","stop","interrupt"
            });
            yield return Record(data,.0625f,19,new[]{
                "quarter","eighth","threeEighths","half","threeQuarters","whole","fifth",
                "mid","fadeOut","later","fromA","blended","reverseFade","lowerWeight",
                "queue","reverseQueue","queuedLoop","loopFade","changeWeight","queuedSeek","thirdEntry"
            });
            Assert.AreEqual(47,data.runs.Count);
            Directory.CreateDirectory("Builds/Captures");
            File.WriteAllText("Builds/Captures/animation-clocks.json",JsonUtility.ToJson(data));
        }

        static IEnumerator Record(Capture data,float dt,int steps,string[] labels)
        {
            var go=new GameObject("Player");
            var cmp=go.AddComponent<Animation>();
            AnimationClip Motion(string name,float duration,float end){
                var clip=new AnimationClip{name=name,legacy=true,frameRate=20};
                clip.SetCurve("",typeof(Transform),"localPosition.x",AnimationCurve.Linear(0,0,duration,end));
                cmp.AddClip(clip,name);
                return clip;
            }
            var a=Motion("A",1,2);var b=Motion("B",.5f,4);
            var u=cmp["A"];var v=cmp["B"];
            cmp.clip=a;
            var old=Time.captureDeltaTime;
            try{
                Time.captureDeltaTime=dt;
                yield return null;
                foreach(string label in labels){
                    cmp.Stop();
                    yield return null;
                    u.speed=v.speed=1;
                    u.wrapMode=v.wrapMode=WrapMode.Once;
                    u.weight=v.weight=0;
                    u.time=v.time=0;
                    go.transform.localPosition=Vector3.right*20;
                    var run=new Run{label=label,dt=dt};
                    if(dt==.125f&&label!="empty"&&label!="idleCross")cmp.Play("A");
                    switch(label){
                    case "once":u.time=.75f;break;
                    case "loop":u.wrapMode=WrapMode.Loop;u.time=.75f;break;
                    case "ping":u.wrapMode=WrapMode.PingPong;u.time=.75f;break;
                    case "overshoot":u.time=.7f;break;
                    case "pause":u.time=.85f;u.speed=0;break;
                    case "start":u.time=1;break;
                    case "reverse":u.time=.25f;u.speed=-1;break;
                    case "zero":u.time=0;u.speed=-1;break;
                    case "quick":u.time=.5f;cmp.CrossFade("B",.125f);break;
                    case "blend":u.time=.5f;cmp.Blend("B",.25f,.25f);break;
                    case "long":u.time=.625f;cmp.CrossFade("B",.5f);break;
                    case "empty":cmp.PlayQueued("B");break;
                    case "idleCross":cmp.CrossFadeQueued("B",.25f);break;
                    case "playNow":u.time=.25f;cmp.PlayQueued("B",QueueMode.PlayNow);break;
                    case "complete":u.time=.5f;cmp.PlayQueued("B");break;
                    case "late":u.time=.95f;cmp.PlayQueued("B");break;
                    case "wait":u.time=.5f;u.speed=0;cmp.PlayQueued("B");break;
                    case "lateLoop":u.time=1.75f;u.wrapMode=WrapMode.Loop;cmp.PlayQueued("B");break;
                    case "ready":u.time=.75f;cmp.CrossFadeQueued("B",.25f);break;
                    case "instant":u.time=.875f;cmp.CrossFadeQueued("B",.25f);break;
                    case "backwards":u.time=.25f;u.speed=-1;cmp.PlayQueued("B");break;
                    case "fadeNearEnd":u.time=.75f;cmp.Blend("A",.3f,.5f);break;
                    case "chain":u.time=.875f;cmp.PlayQueued("B");cmp.PlayQueued("A");break;
                    case "crosschain":u.time=.625f;cmp.CrossFadeQueued("B",.25f);cmp.CrossFadeQueued("A",.25f);break;
                    case "stop":u.time=.75f;cmp.PlayQueued("B");cmp.Stop();break;
                    case "interrupt":u.time=.5f;cmp.PlayQueued("B");cmp.Play("A");break;
                    case "quarter":cmp.CrossFade("A",.25f);break;
                    case "eighth":cmp.CrossFade("A",.125f);break;
                    case "threeEighths":cmp.CrossFade("A",.375f);break;
                    case "half":cmp.CrossFade("A",.5f);break;
                    case "threeQuarters":cmp.CrossFade("A",.75f);break;
                    case "whole":cmp.CrossFade("A",1);break;
                    case "fifth":cmp.CrossFade("A",.2f);break;
                    case "mid":cmp.Play("A");u.time=.6875f;cmp.CrossFade("A",.25f);break;
                    case "fadeOut":cmp.Play("A");u.time=.5f;cmp.Blend("A",0,.25f);break;
                    case "later":cmp.Play("A");u.time=.9375f;cmp.CrossFade("A",.25f);break;
                    case "fromA":cmp.Play("B");cmp.CrossFade("A",.25f);break;
                    case "blended":cmp.Blend("A",.4f,.25f);break;
                    case "reverseFade":u.speed=-1;u.time=1;cmp.CrossFade("A",.25f);break;
                    case "lowerWeight":cmp.Play("A");u.time=.75f;cmp.Blend("A",.3f,.5f);break;
                    case "queue":cmp.Play("A");u.time=.5f;cmp.CrossFadeQueued("B",.2f);break;
                    case "reverseQueue":cmp.Play("A");u.time=.5f;u.speed=-1;cmp.CrossFadeQueued("B",.2f);break;
                    case "queuedLoop":cmp.Play("A");u.wrapMode=WrapMode.Loop;u.time=.75f;cmp.PlayQueued("B");break;
                    case "loopFade":cmp.Play("A");u.wrapMode=WrapMode.Loop;u.time=.75f;cmp.CrossFadeQueued("B",.25f);break;
                    case "changeWeight":cmp.Play("A");u.time=.5f;cmp.CrossFadeQueued("B",.25f);cmp.Blend("A",.25f,.2f);break;
                    case "queuedSeek":cmp.Play("A");u.time=.5f;var w=cmp.CrossFadeQueued("B",.125f);w.time=.1875f;w.speed=.75f;break;
                    case "thirdEntry":cmp.Play("A");u.time=.625f;cmp.CrossFade("B",.125f);cmp.CrossFadeQueued("A",.125f);break;
                    default:throw new ArgumentException(label);
                    }
                    for(int i=0;i<=steps;i++){
                        if(i!=0)yield return null;
                        var frame=new Frame{playing=cmp.isPlaying,x=go.transform.localPosition.x};
                        foreach(AnimationState state in cmp)if(state.enabled)frame.active.Add(new Slot{
                            clip=state.clip.name,queued=state!=u&&state!=v,
                            time=state.time,weight=state.weight,speed=state.speed
                        });
                        run.frames.Add(frame);
                    }
                    data.runs.Add(run);
                }
            }finally{
                Time.captureDeltaTime=old;
                Object.DestroyImmediate(go);
                Object.DestroyImmediate(a);Object.DestroyImmediate(b);
            }
        }
    }
}
#endif
