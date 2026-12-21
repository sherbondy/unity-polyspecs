#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_HALL_PLAYER
using System;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

public sealed class HallCapture : MonoBehaviour
{
    string output;
    int age,errors,index;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        var p=new DirectoryInfo(Application.dataPath);
        while(p!=null&&p.Name!="Hall.app")p=p.Parent;
        var dir=p?.Parent?.FullName;
        if(dir==null||!dir.Contains("/.work/Unity67/Hall/Builds/Hall-")){Application.Quit(3);return;}
        var watch=new GameObject("Reference observer").AddComponent<HallCapture>();
        DontDestroyOnLoad(watch);
        watch.output=dir;
        Time.captureFramerate=30;
        Application.targetFrameRate=60;
        Application.logMessageReceived+=watch.Log;
        // Match independently launched Lenses. SRP and shader globals
        // survive LoadScene, so select a single scene per OS process.
        var args=Environment.GetCommandLineArgs();
        int i=Array.IndexOf(args,"-hall-scene");
        if(i<0||i+1>=args.Length){Application.Quit(4);return;}
        for(int j=1;j<SceneManager.sceneCountInBuildSettings;j++){
            if(Path.GetFileNameWithoutExtension(SceneUtility.GetScenePathByBuildIndex(j))!=args[i+1])continue;
            watch.index=j;
            SceneManager.LoadScene(j);
            return;
        }
        Application.Quit(4);
    }
    void Log(string message,string stack,LogType kind){
        if(kind==LogType.Exception||kind==LogType.Error||kind==LogType.Assert)errors++;
    }
    void LateUpdate(){
        var scene=SceneManager.GetActiveScene();
        if(++age>360||errors>0){Application.Quit(2);return;}
        if(scene.buildIndex!=index||index==0)return;
        var trial=GameObject.Find("Client").GetComponent<HallTrial>();
        if(!trial.complete||age<96)return;
        string label=scene.name;
        var dir=Path.Combine(output,label);
        if(!Directory.Exists(dir)||!dir.StartsWith(output+"/",StringComparison.Ordinal))throw new IOException("Unknown scene");
        using(var writer=new BinaryWriter(File.Create(Path.Combine(dir,"player.values")))){
            writer.Write(trial.checks);
            for(int i=0;i<trial.count;i++)writer.Write(trial.samples[i]);
        }
        using(var writer=new BinaryWriter(File.Create(Path.Combine(dir,"player.phases")))){
            for(int i=0;i<trial.phase;i++){
                writer.Write(trial.phaseChecks[i]);writer.Write(trial.phaseValues[i]);
            }
        }
        Debug.Log("Hall | "+label+" "+trial.phase+" "+trial.checks+" "+trial.count);
        Application.Quit(errors==0?0:2);
    }
}
#endif
