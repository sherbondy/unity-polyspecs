using UnityEngine;

// Attach only to the isolated reference player. Avoid changing Editor,
// package settings or the regular validation client when running this test.
public sealed class TaskPlayer : MonoBehaviour
{
    TaskTrial trial;
    double deadline;
    void Start()
    {
        Application.runInBackground=true;
        deadline=Time.realtimeSinceStartupAsDouble+20;
        trial=gameObject.AddComponent<TaskTrial>();
    }
    void Update()
    {
        if(trial==null||!trial.finished&&Time.realtimeSinceStartupAsDouble<deadline)return;
        bool passed=trial.finished&&string.IsNullOrEmpty(trial.failure)&&trial.checks==106;
        Debug.Log("PolySpecs task reference | "+Application.unityVersion+" | "+SystemInfo.graphicsDeviceType+
            " | "+trial.checks+" checks | "+(passed?"PASS":"FAIL "+trial.failure));
        enabled=false;
        Application.Quit(passed?0:2);
    }
}
