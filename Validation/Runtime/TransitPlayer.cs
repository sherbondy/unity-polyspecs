using System;
using UnityEngine;

public sealed class TransitPlayer : MonoBehaviour
{
    TransitTrial trial;
    double deadline;
    void Start(){
        Application.runInBackground=true;
        deadline=Time.realtimeSinceStartupAsDouble+45;
        trial=gameObject.AddComponent<TransitTrial>();
    }
    void Update(){
        if(trial==null||!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.realtimeSinceStartupAsDouble<deadline)return;
        bool passed=trial.complete&&string.IsNullOrEmpty(trial.failure);
        Debug.Log("PolySpecs transit reference | "+Application.unityVersion+" | "+SystemInfo.graphicsDeviceType+
            " | "+trial.checks+" checks | "+trial.count+" values | "+(passed?"PASS":"FAIL "+trial.failure));
        if(passed){
            var bytes=new byte[trial.count*4];
            Buffer.BlockCopy(trial.samples,0,bytes,0,bytes.Length);
            Debug.Log("PolySpecs transit bytes "+Convert.ToBase64String(bytes));
        }
        enabled=false;
        Application.Quit(passed?0:2);
    }
}
