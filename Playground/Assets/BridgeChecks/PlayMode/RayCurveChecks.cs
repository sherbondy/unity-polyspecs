using System;
using System.IO;
using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.XR.Interaction.Toolkit;
using UnityEngine.XR.Interaction.Toolkit.Interactors;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public class RayCurveChecks
    {
        [Serializable] class Stroke
        {
            public Vector3 origin,direction,ground,up,hit,normal;
            public int lineType,count,index;
            public bool collided;
            public float distance;
            public Vector3[] points;
        }
        [Serializable] class Result
        {
            public List<Stroke> strokes=new List<Stroke>();
        }
        [UnityTest] public IEnumerator RecordRaySamplesAndFirstHit()
        {
            var root=new GameObject("Arc comparison");
            try{
                var manager=root.AddComponent<XRInteractionManager>();
                var floor=new GameObject("Ground");floor.layer=28;
                floor.transform.SetParent(root.transform);
                floor.transform.position=new Vector3(0,-.1f,0);
                floor.AddComponent<BoxCollider>().size=new Vector3(30,.2f,30);
                var target=floor.AddComponent<UnityEngine.XR.Interaction.Toolkit.Interactables.XRSimpleInteractable>();
                target.interactionManager=manager;
                var reference=new GameObject("Reference").transform;reference.SetParent(root.transform);
                var source=new GameObject("Hand ray");source.transform.SetParent(root.transform);
                source.transform.position=new Vector3(.23f,1.4f,-.15f);
                var ray=RayProbe.Make(source,reference);ray.interactionManager=manager;
                var result=new Result();
                for(int i=0;i<9;i++){
                    ray.lineType=(XRRayInteractor.LineType)(i%3);
                    ray.sampleFrequency=19+i;
                    reference.transform.SetPositionAndRotation(new Vector3(.1f*i,.02f*i,0),Quaternion.Euler(0,0,3f*i));
                    source.transform.rotation=Quaternion.Euler(i<3?24:i<6?-17:0,5*i,0);
                    Physics.SyncTransforms();
                    yield return null;
                    yield return null;
                    var s=new Stroke{ground=reference.position,up=reference.up,lineType=i%3};
                    ray.GetLineOriginAndDirection(out s.origin,out s.direction);
                    Assert.That(ray.GetLinePoints(ref s.points,out s.count),Is.True);
                    Assert.That(s.count,Is.EqualTo(i%3==0?2:19+i));
                    Array.Resize(ref s.points,s.count);
                    s.collided=ray.TryGetCurrent3DRaycastHit(out var h,out s.index);
                    if(s.collided){s.hit=h.point;s.normal=h.normal;s.distance=h.distance;}
                    result.strokes.Add(s);
                }
                Assert.That(result.strokes[0].collided&&result.strokes[1].collided&&result.strokes[2].collided);
#if UNITY_EDITOR
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/ray-reference.json",JsonUtility.ToJson(result));
#endif
            }finally{Object.Destroy(root);}
        }
    }
}
