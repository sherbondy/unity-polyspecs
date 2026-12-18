using System.Collections;
using UnityEngine;
using UnityEngine.TestTools;
using NUnit.Framework;

public class HandPad38
{
    [UnityTest]
    public IEnumerator Neutral()
    {
        var node = new GameObject("Trigger");
        try
        {
            var type = System.Type.GetType("HandPadTrial, Assembly-CSharp", true);
            var trial = node.AddComponent(type);
            yield return null;
            var checks = type.GetField("startChecks").GetValue(trial);
            var summary = type.GetField("summary").GetValue(trial);
            Debug.Log("MEASURE: " + summary + " " + checks);
            Assert.AreEqual(12, checks);
            Assert.AreEqual("HandPad neutral", summary);
        }
        finally { Object.DestroyImmediate(node); }
    }
}
