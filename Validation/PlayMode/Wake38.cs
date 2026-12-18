using System.Collections;
using UnityEngine;
using UnityEngine.TestTools;
using NUnit.Framework;

public class Wake38
{
    [UnityTest]
    public IEnumerator Sequence()
    {
        var node = new GameObject("Trigger");
        try
        {
            var type = System.Type.GetType("WakeTrial, Assembly-CSharp", true);
            var trial = node.AddComponent(type);
            type.GetField("run").SetValue(trial, true);
            for (int i=0; i<8; i++) yield return null;
            var checks = type.GetField("checks").GetValue(trial);
            var summary = type.GetField("summary").GetValue(trial);
            Debug.Log("MEASURE: " + summary + " " + checks);
            Assert.AreEqual(14, checks);
            Assert.AreEqual("Wake PASS", summary);
        }
        finally { Object.DestroyImmediate(node); }
    }
}
