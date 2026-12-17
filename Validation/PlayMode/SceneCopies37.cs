using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
using NUnit.Framework;

public class SceneCopies37
{
    [UnityTest]
    public IEnumerator Loads()
    {
        yield return SceneManager.LoadSceneAsync("Jetty", LoadSceneMode.Single);
        var runner = GameObject.Find("Trigger").GetComponent("SceneCopiesTrial");
        Assert.IsNotNull(runner);
        var type = runner.GetType();
        for (int i = 0; i < 480 && type.GetField("summary").GetValue(runner) as string != "SceneCopies PASS"; ++i)
            yield return null;
        Debug.Log("MEASURE: " + type.GetField("summary").GetValue(runner) + " " + type.GetField("checks").GetValue(runner));
        Assert.AreEqual(25, type.GetField("checks").GetValue(runner));
        Assert.AreEqual("SceneCopies PASS", type.GetField("summary").GetValue(runner));
    }
}
