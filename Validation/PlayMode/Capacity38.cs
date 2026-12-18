using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using NUnit.Framework;

public class Capacity38
{
    [UnityTest]
    public IEnumerator Loads()
    {
        yield return SceneManager.LoadSceneAsync("Station", LoadSceneMode.Single);
        var runner = GameObject.Find("Trigger").GetComponent("CapacityTrial");
        Assert.IsNotNull(runner);
        var type = runner.GetType();
        double deadline = Time.realtimeSinceStartupAsDouble + 60;
        while (Time.realtimeSinceStartupAsDouble < deadline && type.GetField("summary").GetValue(runner) as string != "Capacity PASS")
            yield return null;
        Debug.Log("MEASURE: " + type.GetField("summary").GetValue(runner) + " " + type.GetField("checks").GetValue(runner));
        Assert.AreEqual(42, type.GetField("checks").GetValue(runner));
        Assert.AreEqual("Capacity PASS", type.GetField("summary").GetValue(runner));
    }
}
