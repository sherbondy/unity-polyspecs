using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class GuideChecks
    {
        [UnityTest]
        public IEnumerator RunGuideScripts()
        {
#if UNITY_EDITOR
            var program=UnityEditor.AssetDatabase.LoadAssetAtPath<ComputeShader>("Assets/CanvasLab/Score.compute");
            Assert.IsTrue(program);
            Assert.IsTrue(SystemInfo.supportsComputeShaders && SystemInfo.supportsAsyncGPUReadback);
            var buffer=new GameObject("Buffer").AddComponent<BufferScore>();
            var gate=new GameObject("Gate").AddComponent<RoundGate>();
            var cancel=new GameObject("Cancel").AddComponent<CancelRound>();
            var doomed=new GameObject("Cancelled").AddComponent<RoundGate>();
            cancel.gate=doomed;
            buffer.program=program;
            try{
                for(int i=0;i<60;i++)yield return null;
                Assert.AreEqual(25,gate.points);
                Assert.AreEqual(72f,buffer.total);
                Assert.AreEqual(0,cancel.after);
                Assert.IsTrue(cancel.cancelled && cancel.removed);
                Assert.AreEqual(0,doomed.points);
                Debug.Log("Guide reference | 25 points, GPU total 72, cancelled 0");
            }finally{
                Object.Destroy(buffer.gameObject);
                Object.Destroy(gate.gameObject);
                Object.Destroy(cancel.gameObject);
                if(doomed)Object.Destroy(doomed.gameObject);
            }
#else
            Assert.Ignore("Import the manual examples in the Editor.");
            yield break;
#endif
        }
    }
}
