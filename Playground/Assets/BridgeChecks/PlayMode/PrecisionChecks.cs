using System;
using System.Collections;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Checks
{
    public sealed class PrecisionChecks
    {
        [Serializable] class Record {public int[] steps; public float[] samples; public int flags;}
        [UnityTest] public IEnumerator FloatStorageAndLoopTermination()
        {
            var go=new GameObject("Float test");
            try{
                var p=go.AddComponent<PrecisionProbe>();
                yield return null;
                yield return null;
                Assert.AreEqual(31,p.flags);
                Assert.AreEqual(4,p.steps[4*PrecisionProbe.Columns]);
                for(int k=0;k<p.steps.Length;k++){
                    int first=k-k%PrecisionProbe.Columns;
                    Assert.Greater(p.steps[k],0);
                    Assert.AreEqual(p.steps[first],p.steps[k]);
                    Assert.AreEqual(p.samples[first],p.samples[k]);
                }
                var data=new Record{steps=p.steps,samples=p.samples,flags=p.flags};
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/precision-reference.json",JsonUtility.ToJson(data));
            }finally{UnityEngine.Object.DestroyImmediate(go);}
        }
    }
}
