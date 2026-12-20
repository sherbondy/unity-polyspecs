#if UNITY_EDITOR
using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class SensorEvent : MonoBehaviour
    {
        public string log="";
        void OnTriggerEnter2D(Collider2D c)=>log+="E";
        void OnTriggerStay2D(Collider2D c)=>log+="S";
        void OnTriggerExit2D(Collider2D c)=>log+="X";
    }
    public sealed class SensorChecks
    {
        [Serializable] public sealed class Record
        {
            public int fixture,body,scenario;
            public int[] touch;
            public string[] events;
            public float[] distances,positions;
        }
        [UnityTest] public IEnumerator TriggerPhase()
        {
            var local=SceneManager.CreateScene("Trigger phases",new CreateSceneParameters(LocalPhysicsMode.Physics2D));
            var physics=local.GetPhysicsScene2D();
            var previous=Physics2D.autoSyncTransforms;
            var rows=new List<string>();
            var all=new List<GameObject>();
            try {
                Assert.IsTrue(physics.IsValid());
                GameObject Make(string n,Vector2 p){
                    var go=new GameObject(n);
                    SceneManager.MoveGameObjectToScene(go,local);
                    go.transform.position=p;
                    all.Add(go);
                    return go;
                }
                const float dt=.02f;
                for(int fixture=0;fixture<3;fixture++)
                for(int body=0;body<3;body++)
                for(int scenario=0;scenario<6;scenario++){
                    Physics2D.autoSyncTransforms=scenario%2!=0;
                    var start=scenario>=4?0:-1.45f;
                    var traveler=Make("Probe",new Vector2(start,0));
                    var sensor=traveler.AddComponent<BoxCollider2D>();
                    sensor.size=Vector2.one*.5f;
                    sensor.isTrigger=scenario<2||scenario>3;
                    var rb=traveler.AddComponent<Rigidbody2D>();
                    rb.gravityScale=0;
                    rb.linearVelocity=Vector2.right*15;
                    var callbacks=traveler.AddComponent<SensorEvent>();
                    var target=Make("Volume",Vector2.zero);
                    if(body!=0){
                        var other=target.AddComponent<Rigidbody2D>();
                        other.bodyType=body==1?RigidbodyType2D.Kinematic:RigidbodyType2D.Dynamic;
                        other.gravityScale=0;
                    }
                    Collider2D c;
                    if(fixture==0)c=target.AddComponent<BoxCollider2D>();
                    else if(fixture==1)c=target.AddComponent<CircleCollider2D>();
                    else {
                        var poly=target.AddComponent<PolygonCollider2D>();
                        poly.points=new[]{new Vector2(-.5f,-.5f),new Vector2(.5f,-.5f),new Vector2(.5f,.5f),new Vector2(-.5f,.5f)};
                        c=poly;
                    }
                    c.isTrigger=!sensor.isTrigger;
                    var r=new Record{fixture=fixture,body=body,scenario=scenario,touch=new int[10],events=new string[10],
                        distances=new float[10],positions=new float[10]};
                    for(int i=0;i<10;i++){
                        callbacks.log="";
                        Assert.IsTrue(physics.Simulate(dt));
                        r.events[i]=callbacks.log;
                        r.positions[i]=rb.position.x;
                        r.touch[i]=c.IsTouching(sensor)?1:0;
                        r.distances[i]=sensor.Distance(c).distance;
                    }
                    rows.Add(JsonUtility.ToJson(r));
                    foreach(var item in all)UnityEngine.Object.DestroyImmediate(item);
                    all.Clear();
                }
                File.WriteAllLines("Builds/contact-time.ndjson",rows);
                Assert.AreEqual(54,rows.Count);
            }
            finally {
                Physics2D.autoSyncTransforms=previous;
                foreach(var item in all)if(item)UnityEngine.Object.DestroyImmediate(item);
                SceneManager.UnloadSceneAsync(local);
            }
            yield return null;
        }
    }
}
#endif
