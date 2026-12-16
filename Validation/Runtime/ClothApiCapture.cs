using System.Collections;
using System.IO;
using System;
using UnityEngine;

public sealed class ClothApiCapture : MonoBehaviour
{
    public ClothApiTrial trial;
    int errors;
    double deadline;
    void Awake()
    {
        deadline=Time.realtimeSinceStartupAsDouble+80;
        Application.logMessageReceived+=(s,stack,type)=>{
            if(type==LogType.Exception||type==LogType.Assert||type==LogType.Error)errors++;
        };
        Time.captureDeltaTime=.02f;
        Time.fixedDeltaTime=.02f;
        Application.runInBackground=true;
        QualitySettings.vSyncCount=0;
    }
    void Update()
    {
        if(Time.realtimeSinceStartupAsDouble>deadline){
            Debug.LogError("Cloth API deadline");Application.Quit(4);
        }
    }
    IEnumerator Start()
    {
        if(Application.isEditor||SystemInfo.graphicsDeviceType!=UnityEngine.Rendering.GraphicsDeviceType.Metal){
            Application.Quit(2);yield break;
        }
        var dir=Directory.GetParent(Application.dataPath);
        while(dir!=null&&dir.Name!="ClothLab")dir=dir.Parent;
        if(dir==null||!Directory.Exists(Path.Combine(dir.FullName,"ProjectSettings"))){Application.Quit(3);yield break;}
        var wait=new WaitForEndOfFrame();
        using(var w=new BinaryWriter(File.Create(Path.Combine(dir.FullName,"Builds","ClothReference-api.bin")))){
            for(int i=1;i<=110;i++){
                yield return wait;
                if(trial.step!=i)throw new InvalidOperationException("Unaligned trial");
                var p=trial.cloth.vertices;
                w.Write(i);w.Write(trial.cloth.enabled);w.Write(p.Length);
                foreach(var v in p){w.Write(v.x);w.Write(v.y);w.Write(v.z);}
            }
            w.Write(trial.count);
            for(int i=0;i<trial.count;i++)w.Write(trial.samples[i]);
        }
        Debug.Log("Cloth commands | "+Application.unityVersion+" | Metal | "+trial.count+" samples | "+trial.step+" frames | "+errors+" errors");
        Application.Quit(errors==0?0:3);
    }
}
