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
    public sealed class RigidSyncChecks
    {
        [Serializable] sealed class Sample
        {
            public int scenario, phase;
            public float x, angle, physicsX, physicsAngle;
        }
        [Serializable] sealed class Trace
        {
            public List<Sample> samples=new List<Sample>();
        }
        [UnityTest] public IEnumerator PendingMotion()
        {
            var previous=Physics.simulationMode;
            var automatic=Physics.autoSyncTransforms;
            var rows=new Trace();
            try{
                Physics.simulationMode=SimulationMode.Script;
                for(int i=0;i<16;i++){
                    Physics.autoSyncTransforms=i>=8;
                    var g=new GameObject("Motor");
                    try{
                        g.AddComponent<BoxCollider>();
                        var b=g.AddComponent<Rigidbody>();
                        b.isKinematic=true;
                        Physics.SyncTransforms();
                        Physics.Simulate(.02f);
                        var t=g.transform;
                        void Record(int phase){
                            rows.samples.Add(new Sample{scenario=i,phase=phase,x=t.position.x,angle=t.eulerAngles.y,
                                physicsX=b.position.x,physicsAngle=b.rotation.eulerAngles.y});
                        }
                        var q=Quaternion.Euler(0,30,0);
                        var target=Quaternion.Euler(0,80,0);
                        int mode=i%8;
                        if(mode==1||mode==2||mode==5||mode==7)t.SetPositionAndRotation(Vector3.right,q);
                        if(mode==3)b.position=Vector3.right;
                        if(mode==4)b.rotation=q;
                        if(mode==2)Physics.SyncTransforms();
                        if(mode==7)g.AddComponent<FixedJoint>();
                        Record(0);
                        if(mode!=5)b.MovePosition(Vector3.right*4);
                        b.MoveRotation(target);
                        if(mode==6)t.SetPositionAndRotation(Vector3.right,q);
                        Record(1);
                        Physics.SyncTransforms();
                        Record(2);
                        Physics.Simulate(.02f);
                        Record(3);
                        Physics.Simulate(.02f);
                        Record(4);
                        Assert.IsTrue(float.IsFinite(t.position.x));
                    }finally{Object.Destroy(g);}
                    yield return null;
                }
                Directory.CreateDirectory("Builds");
                File.WriteAllText("Builds/rigid-sync.json",JsonUtility.ToJson(rows));
            }finally{
                Physics.autoSyncTransforms=automatic;
                Physics.simulationMode=previous;
            }
        }
    }
}
