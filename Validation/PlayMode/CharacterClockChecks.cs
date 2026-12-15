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
    public sealed class CharacterClockChecks
    {
        [Serializable] sealed class Sample
        {
            public int scenario,frame;
            public float dt,inputX,inputY;
            public Vector3 position,velocity;
            public bool grounded;
        }
        [Serializable] sealed class Trace
        {
            public List<Sample> samples=new List<Sample>();
        }
        [UnityTest] public IEnumerator FallAndSteer()
        {
            var previous=Time.captureDeltaTime;
            var gravity=Physics.gravity;
            var plane=GameObject.CreatePrimitive(PrimitiveType.Cube);
            var trace=new Trace();
            try{
                Time.captureDeltaTime=.02f;
                plane.transform.localScale=new Vector3(20,.2f,20);
                for(int j=0;j<4;j++){
                    plane.transform.position=new Vector3(0,j==0?-1.1f:-.1f,0);
                    Physics.gravity=j==3?new Vector3(2,-4,1):new Vector3(0,-9.81f,0);
                    var unit=new GameObject("Probe");
                    try{
                        unit.transform.position=j>=2?Vector3.up*.4f:Vector3.zero;
                        var c=unit.AddComponent<CharacterController>();
                        c.radius=.25f;c.height=1.8f;c.center=new Vector3(0,.9f,0);c.skinWidth=.01f;c.minMoveDistance=0;
                        Physics.SyncTransforms();
                        yield return null;
                        if(j==0)c.Move(Vector3.right*.1f);
                        for(int i=0;i<(j==0?41:36);i++){
                            var input=new Vector3(j==0?1:i<3?1:i<5?-2:.5f,j%2==0?400:0,0);
                            if(j==1&&i==5)c.Move(Vector3.up*.7f);
                            var grounded=c.SimpleMove(input);
                            Assert.AreEqual(grounded,c.isGrounded);
                            trace.samples.Add(new Sample{scenario=j,frame=i,dt=Time.deltaTime,
                                inputX=input.x,inputY=input.y,position=unit.transform.position,
                                velocity=c.velocity,grounded=grounded});
                            yield return null;
                        }
                    }finally{Object.Destroy(unit);}
                }
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/character-clock.json",JsonUtility.ToJson(trace));
            }finally{
                Time.captureDeltaTime=previous;
                Physics.gravity=gravity;
                Object.Destroy(plane);
            }
        }
    }
}
