#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_CELL_PLAYER
using System;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

// Only the Unity reference player loads this observer. One executable
// visits the scenes in build order and never mutates a client's state.
public sealed class CellCapture : MonoBehaviour
{
    static readonly string[] Cases={"queryarrays","polygonpaths","tileedits"};
    int scene,age,errors;
    string root;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(!Application.isBatchMode||SceneManager.GetActiveScene().name!=Cases[0])return;
        var dir=new DirectoryInfo(Application.dataPath);
        while(dir!=null&&dir.Name!="Cells.app")dir=dir.Parent;
        var dest=dir?.Parent?.FullName;
        if(dest==null||!dest.Contains("/.work/Unity67/Tiles/Builds/Cells-")){Application.Quit(3);return;}
        var watch=new GameObject("Cell observer").AddComponent<CellCapture>();
        watch.root=dest;
        DontDestroyOnLoad(watch);
        Application.logMessageReceived+=watch.OnLog;
    }
    void OnLog(string text,string trace,LogType kind){
        if(kind==LogType.Exception||kind==LogType.Error||kind==LogType.Assert)errors++;
    }
    void LateUpdate(){
        if(scene>=Cases.Length)return;
        var active=SceneManager.GetActiveScene();
        if(++age>300||errors>0){Application.Quit(2);return;}
        if(Cases[scene]!=active.name)return;
        var client=GameObject.Find("Client");
        if(!client)return;
        switch(client.GetComponent<MonoBehaviour>()){
            case QueryTrial q:Read(q.complete,q.failure,q.checks,q.samples,q.count,q.phase,q.phaseChecks,q.phaseValues);break;
            case ContoursTrial c:Read(c.complete,c.failure,c.checks,c.samples,c.count,c.phase,c.phaseChecks,c.phaseValues);break;
            case BoardTrial b:Read(b.complete,b.failure,b.checks,b.samples,b.count,b.phase,b.phaseChecks,b.phaseValues);break;
            default:throw new InvalidOperationException(active.name);
        }
    }
    void Read(bool complete,string failure,int checks,float[] values,int count,int phase,int[] ticks,int[] offsets){
        if(!string.IsNullOrEmpty(failure))throw new InvalidOperationException(failure);
        if(!complete)return;
        var label=Cases[scene];
        var dir=Path.Combine(root,label);
        using(var data=new BinaryWriter(File.Create(Path.Combine(dir,"player.values")))){
            data.Write(checks);
            for(int i=0;i<count;i++)data.Write(values[i]);
        }
        using(var data=new BinaryWriter(File.Create(Path.Combine(dir,"player.phases")))){
            for(int i=0;i<phase;i++){
                data.Write(ticks[i]);
                data.Write(offsets[i]);
            }
        }
        Debug.Log("Cells | "+label+" "+phase+" "+checks+" "+count);
        age=0;
        if(++scene==Cases.Length){Application.Quit(errors==0?0:2);return;}
        SceneManager.LoadScene(scene);
    }
}
#endif
