#if UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR && POLYSPECS_RIG_PLAYER
using System;
using System.IO;
using UnityEngine;
using UnityEngine.SceneManagement;

// Only the Unity reference player loads this observer. One executable
// visits the scenes in build order and never mutates a client's state.
public sealed class RigCapture : MonoBehaviour
{
    static readonly string[] Cases={"acoustics","geometry","filters","batchqueries","savegraph","devices","formation","valley","sheetgui"};
    int scene,age,errors;
    string root;
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!=Cases[0])return;
        var dir=new DirectoryInfo(Application.dataPath);
        while(dir!=null&&dir.Name!="Rigs.app")dir=dir.Parent;
        var dest=dir?.Parent?.FullName;
        if(dest==null||!dest.Contains("/.work/Unity67/Room/Builds/Rigs-")){Application.Quit(3);return;}
        // Give the audio thread time to request real generator buffers in batch mode.
        Application.targetFrameRate=32;
        var watch=new GameObject("Rig observer").AddComponent<RigCapture>();
        watch.root=dest;
        DontDestroyOnLoad(watch);
        Application.logMessageReceived+=watch.OnLog;
        // A real window is required for OnGUI. Run it separately from
        // the sound controls, with output disabled and a fixed size.
        if(!Application.isBatchMode){
            Application.runInBackground=true;
            watch.scene=Cases.Length-1;
            SceneManager.LoadScene(watch.scene);
        }
    }
    void OnLog(string text,string trace,LogType kind){
        if(kind==LogType.Exception||kind==LogType.Error||kind==LogType.Assert)errors++;
    }
    void LateUpdate(){
        if(scene>=Cases.Length)return;
        var active=SceneManager.GetActiveScene();
        if(++age>30000||errors>0){Application.Quit(2);return;}
        if(Cases[scene]!=active.name)return;
        var client=GameObject.Find("Client");
        if(!client)return;
        switch(client.GetComponent<MonoBehaviour>()){
            case RoomTrial q:Read(q.complete,q.failure,q.checks,q.samples,q.count,q.phase,q.phaseChecks,q.phaseValues);break;
            case GeometryTrial g:Read(g.complete,g.failure,g.checks,g.samples,g.count,g.phase,g.phaseChecks,g.phaseValues);break;
            case FilterTrial f:Read(f.complete,f.failure,f.checks,f.samples,f.count,f.phase,f.phaseChecks,f.phaseValues);break;
            case CastTrial p:Read(p.complete,p.failure,p.checks,p.samples,p.count,p.phase,p.phaseChecks,p.phaseValues);break;
            case SaveTrial s:Read(s.complete,s.failure,s.checks,s.samples,s.count,s.phase,s.phaseChecks,s.phaseValues);break;
            case DeviceLayoutTrial q0:Read(q0.complete,q0.failure,q0.checks,q0.samples,q0.count,q0.phase,q0.phaseChecks,q0.phaseValues);break;
            case FormationTrial q1:Read(q1.complete,q1.failure,q1.checks,q1.samples,q1.count,q1.phase,q1.phaseChecks,q1.phaseValues);break;
            case ValleyTrial q2:Read(q2.complete,q2.failure,q2.checks,q2.samples,q2.count,q2.phase,q2.phaseChecks,q2.phaseValues);break;
            case PanelTrial q3:Read(q3.complete,q3.failure,q3.checks,q3.samples,q3.count,q3.phase,q3.phaseChecks,q3.phaseValues);break;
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
        Debug.Log("Rigs | "+label+" "+phase+" "+checks+" "+count);
        age=0;
        if(++scene==Cases.Length||(Application.isBatchMode&&scene==Cases.Length-1)){Application.Quit(errors==0?0:2);return;}
        SceneManager.LoadScene(scene);
    }
}
#endif
