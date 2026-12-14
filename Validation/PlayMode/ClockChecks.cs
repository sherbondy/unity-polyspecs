using System.Collections;
using System.Collections.Generic;
using System.IO;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;
using PolySpecs.Lab;

namespace PolySpecs.Measurements
{
    public sealed class ClockChecks
    {
        [System.Serializable]
        sealed class Sample
        {
            public int number;
            public float[] state;
            public int[] events;
            public float dt;
            public float scale;
        }
        [System.Serializable]
        sealed class Tape
        {
            public List<Sample> frames = new List<Sample>();
        }

        [UnityTest]
        public IEnumerator DefaultAndUnscaledClocks()
        {
            float scale=Time.timeScale,step=Time.captureDeltaTime;
            var timeline=new Tape();
            GameObject root=null;
            try{
                Time.captureDeltaTime=0;
                Time.timeScale=1;
                yield return null;
                root=new GameObject("Clock");
                var driver=root.AddComponent<ClockDriver>();
                for(int i=0;i<15;i++){
                    Time.timeScale=i>=4&&i<11?.5f:1f;
                    yield return null;
                    if(driver.completed==0)yield return null;
                    Assert.AreEqual(i+1,driver.completed);
                    timeline.frames.Add(new Sample{
                        number=driver.completed,
                        state=(float[])driver.record.Clone(),events=(int[])driver.stats.Clone(),
                        dt=driver.unscaled,scale=driver.unscaled>0?driver.record[4]/driver.unscaled:1
                    });
                }
                File.WriteAllText("Builds/clocks.json",JsonUtility.ToJson(timeline));
                Assert.AreEqual(1,driver.stats[3]);
                Assert.AreEqual(0,driver.stats[12]);
            }finally{
                if(root)Object.Destroy(root);
                Time.captureDeltaTime=step;
                Time.timeScale=scale;
            }
        }
    }
}
