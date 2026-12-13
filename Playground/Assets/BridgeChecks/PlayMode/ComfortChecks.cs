using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using UnityEngine.XR.Interaction.Toolkit.Locomotion.Comfort;
using Object=UnityEngine.Object;

namespace PolySpecs.Checks
{
    public sealed class ComfortChecks
    {
        [Serializable] public class Row
        {
            public float dt,scale,size,feather,y;
            public Color inner,outer;
            public bool locked;
        }
        [Serializable] public class History
        {
            public int checks;
            public List<Row> rows=new List<Row>();
        }

        [UnityTest]
        public IEnumerator OverlapPauseAndReverse()
        {
            float scale=Time.timeScale;
            var root=GameObject.CreatePrimitive(PrimitiveType.Quad);
            root.SetActive(false);
            var result=new History();
            try
            {
                Time.timeScale=1;
                yield return null;
                yield return null;
                var controller=root.AddComponent<TunnelingVignetteController>();
                var probe=root.AddComponent<ComfortProbe>();
                ComfortProbe.Configure(probe,controller);
                probe.running=false;
                root.SetActive(true);
                yield return null;
                yield return null;
                yield return null;
                probe.running=true;
                for(int i=0;i<72;i++){
                    // Unity's batch runner can execute hundreds of updates
                    // per millisecond. Pace the reference frames so unscaled
                    // transitions elapse, then replay the measured time deltas.
                    System.Threading.Thread.Sleep(18);
                    yield return null;
                    Assert.AreEqual(i+1,probe.frame);
                    var p=controller.currentParameters;
                    result.rows.Add(new Row{dt=Time.unscaledDeltaTime,scale=Time.timeScale,size=p.apertureSize,
                        feather=p.featheringEffect,inner=p.vignetteColor,outer=p.vignetteColorBlend,locked=p.easeInTimeLock,
                        y=controller.transform.localPosition.y});
                }
                result.checks=probe.checks;
                Assert.AreEqual(7,result.checks);
                Assert.AreEqual(0,result.rows[10].scale);
                Assert.IsTrue(result.rows.Exists(r=>r.scale==0&&Mathf.Abs(r.size-.31f)<.0001f));
                Assert.AreEqual(1,result.rows[71].size,.0001f);
                Directory.CreateDirectory("Builds/Tests");
                File.WriteAllText("Builds/Tests/comfort-reference.json",JsonUtility.ToJson(result));
            }
            finally
            {
                Object.Destroy(root);
                Time.timeScale=scale;
            }
        }
    }
}
