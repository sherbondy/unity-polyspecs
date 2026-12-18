using System.Collections;
using UnityEngine;
using UnityEngine.TestTools;
using NUnit.Framework;

public class Gate38
{
    [UnityTest]
    public IEnumerator Crosses()
    {
        var node = new GameObject("Trigger");
        try
        {
            var type = System.Type.GetType("GateTrial, Assembly-CSharp", true);
            var trial = node.AddComponent(type);
            type.GetField("run").SetValue(trial, true);
            yield return null;
            var checks = type.GetField("checks").GetValue(trial);
            var summary = type.GetField("summary").GetValue(trial);
            Debug.Log("MEASURE: " + summary + " " + checks);
            Assert.AreEqual(99, checks);
            Assert.AreEqual("Gate PASS", summary);
        }
        finally { Object.DestroyImmediate(node); }
    }
}
