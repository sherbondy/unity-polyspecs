using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.XR.Interaction.Toolkit.Utilities.Tweenables.Primitives;

namespace PolySpecs.Checks
{
    public sealed class BindingChecks
    {
        [System.Serializable]
        sealed class Snapshot
        {
            public float value,first,second,result;
            public bool unbound,bound,completed;
            public int changes,count;
            public Vector3 point;
            public Quaternion orientation;
            public float[] results;
        }

        [UnityTest] public IEnumerator SubscriptionsAndTweenJobOrdering()
        {
            var probe=new GameObject("Listening").AddComponent<BindingProbe>();
            var tween=new FloatTweenableVariable();
            try{
                yield return null;
                // Copy the previous async job result before Dispose completes the next.
                var snapshot=new Snapshot{
                    value=probe.value,first=probe.first,second=probe.second,result=probe.result,
                    bound=probe.bound,unbound=probe.unbound,count=probe.count,changes=probe.changes,
                    point=probe.point,orientation=probe.orientation,results=new float[24]
                };
                tween.Value=1;tween.target=11;
                for(int i=0;i<24;i++){
                    tween.HandleTween((i+1)/24f);
                    snapshot.results[i]=tween.Value;
                }
                yield return new WaitForSeconds(.3f);
                snapshot.completed=probe.completed;
                Assert.That(probe.completed&&probe.bound&&probe.unbound);
                Assert.That(probe.count,Is.EqualTo(0));
                Assert.That(probe.changes,Is.EqualTo(3));
                Assert.That(probe.value,Is.EqualTo(13));
                Assert.That(probe.first,Is.EqualTo(2));
                Assert.That(probe.second,Is.EqualTo(4));
                Assert.That(probe.result,Is.EqualTo(10));
                Assert.That(Vector3.Distance(snapshot.point,new Vector3(2,1.5f,-1)),Is.LessThan(.0001f));
                Assert.That(Quaternion.Angle(probe.orientation,Quaternion.Euler(0,45,0)),Is.LessThan(.05f));
#if UNITY_EDITOR
                string builds=Path.GetFullPath(Path.Combine(Application.dataPath,"..","Builds","Tests"));
                Directory.CreateDirectory(builds);
                File.WriteAllText(Path.Combine(builds,"bindings-reference.json"),JsonUtility.ToJson(snapshot,true));
#endif
            }finally{
                tween.Dispose();
                Object.Destroy(probe.gameObject);
            }
            yield return null;
        }
    }
}
