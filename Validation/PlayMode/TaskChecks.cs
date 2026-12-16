using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class TaskChecks
    {
        [UnityTest]
        public IEnumerator StandardTasks()
        {
            if(Application.isBatchMode)
                Assert.Inconclusive("EndOfFrameAsync needs a rendering player. Run TaskReference or use the interactive Editor.");
            var go=new GameObject("Tasks");
            try{
                var t=go.AddComponent<TaskTrial>();
                double deadline=Time.realtimeSinceStartupAsDouble+12;
                while(!t.finished&&Time.realtimeSinceStartupAsDouble<deadline)yield return null;
                Assert.IsTrue(t.finished,"Stopped after "+t.checks);
                Assert.IsTrue(string.IsNullOrEmpty(t.failure),"After "+t.checks+" checks "+t.failure);
                Debug.Log("Standard task checks "+t.checks);
                Assert.AreEqual(106,t.checks);
            }finally{Object.Destroy(go);}
        }
    }
}
