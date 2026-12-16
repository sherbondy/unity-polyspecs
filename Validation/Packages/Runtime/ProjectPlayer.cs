using System;
using System.Collections;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;
using static PolySpecs.Measurements.ProjectObservation;

// This script lives only on the empty bootstrap scene in a private player.
// Launch once per scene. Static fields are reset by the process boundary.
public sealed class ProjectPlayer : MonoBehaviour
{
    public string[] ids,hashes;
    public bool[] geometry;
    Snapshot trace;
    int errors;
    double limit;
    bool loading,done;

    void Report(string msg,string stack,LogType type)
    {
        if(type==LogType.Exception||type==LogType.Assert||type==LogType.Error)errors++;
    }
    void Fail(string site){Debug.Log("Reference stopped at "+site);Finish(false);}
    void Finish(bool pass)
    {
        if(done)return;
        done=true;
        Debug.Log("PolySpecs player result | "+Application.unityVersion+" | "+SystemInfo.graphicsDeviceType+
            " | "+(trace?.frames??0)+" frames | "+errors+" errors | "+(pass?"PASS":"FAIL"));
        Application.Quit(pass?0:2);
    }
    void Update()
    {
        if(!done&&limit>0&&Time.realtimeSinceStartupAsDouble>limit)Finish(false);
    }
    IEnumerator CountEndFrames()
    {
        var wait=new WaitForEndOfFrame();
        while(!done){
            yield return wait;
            if(loading)trace.endFrames++;
        }
    }
    IEnumerator Start()
    {
        limit=Time.realtimeSinceStartupAsDouble+60;
        var args=Environment.GetCommandLineArgs();
        int key=Array.IndexOf(args,"-polyScene");
        if(Application.isEditor||key<0||key+1>=args.Length||SystemInfo.graphicsDeviceType==UnityEngine.Rendering.GraphicsDeviceType.Null){
            Fail("runner");yield break;
        }
        int index=Array.IndexOf(ids,args[key+1]);
        if(index<0){Fail("index");yield break;}
        int sceneIndex=index+1;
        var path=SceneUtility.GetScenePathByBuildIndex(sceneIndex);
        string id=ids[index];
        // A macOS player sets its working directory to the app bundle.
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="CompatLab")root=root.Parent;
        if(root==null||root.Parent?.Name!=".work"){Fail("location");yield break;}
        var file=Path.Combine(root.FullName,path);
        var directory=Path.Combine(root.FullName,"Builds","PlayerAudit");
        if(!File.Exists(file)||hashes[index]!=Digest(file)||!Directory.Exists(directory)){
            Fail("source check");yield break;
        }
        Application.runInBackground=true;
        Time.captureDeltaTime=1f/60;
        Time.timeScale=1;
        trace=new Snapshot{source=hashes[index],unity=Application.unityVersion,geometry=geometry[index]};
        Application.logMessageReceived+=Report;
        void Loaded(Scene active, LoadSceneMode mode)
        {
            if(active.path!=path)return;
            SceneManager.SetActiveScene(active);
            trace.fixedEpoch=Time.fixedTimeAsDouble;
            UnityEngine.Random.InitState(trace.seed);
            loading=true;
        }
        StartCoroutine(CountEndFrames());
        SceneManager.sceneLoaded+=Loaded;
        try{
            using var capture=new Observation(path,trace);
            yield return SceneManager.LoadSceneAsync(sceneIndex,LoadSceneMode.Additive);
            while(trace.frames<60&&capture.error==null&&!done)yield return null;
            if(capture.error!=null)Debug.LogException(capture.error);
            if(done)yield break;
            bool good=loading&&trace.source==Digest(file)&&trace.frames==60&&trace.endFrames>=60&&
                trace.renderFrames==60&&trace.rendered>=60&&trace.poses.Count>0&&trace.scripts>0&&errors==0;
            Debug.Log("PolySpecs rendered | "+trace.rendered+" | frames "+trace.renderFrames+" | frame ends "+trace.endFrames+
                " | "+trace.width+"x"+trace.height+" | "+trace.poses.Count+" active");
            if(good)File.WriteAllText(Path.Combine(directory,id+".play"),JsonUtility.ToJson(trace));
            Finish(good);
        }
        finally{
            SceneManager.sceneLoaded-=Loaded;
            Application.logMessageReceived-=Report;
        }
    }
}
