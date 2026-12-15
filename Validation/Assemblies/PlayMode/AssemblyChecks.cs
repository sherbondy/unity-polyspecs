#if UNITY_EDITOR
using System.Collections;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.TestTools;

namespace PolySpecs.Measurements
{
    public sealed class AssemblyChecks
    {
        [UnityTest]
        public IEnumerator CommonContracts()
        {
            var obj=new GameObject("Assembly");
            try{
                var test=obj.AddComponent<MonoClients.AssemblyTrial>();
                UnityEditor.Events.UnityEventTools.AddPersistentListener(test.onMessage,test.Receive);
                UnityEditor.Events.UnityEventTools.AddPersistentListener(test.onMessage,test.Other);
                test.onMessage.SetPersistentListenerState(1,UnityEngine.Events.UnityEventCallState.Off);
                yield return null;
                Assert.IsTrue(test.complete,"Stopped after "+test.checks+" checks");
                Assert.IsTrue(string.IsNullOrEmpty(test.failure),test.failure);
                Assert.AreEqual(32,test.checks);
            }finally{Object.Destroy(obj);}
        }
    }
}
#endif
