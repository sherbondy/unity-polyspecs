#if POLYSPECS_CORE_PLAYER && UNITY_STANDALONE_OSX && UNITY_6000_7_OR_NEWER && !UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.SceneManagement;

// Standalone observer. Runs only inside the isolated validation player.
public sealed class CoreCapture : MonoBehaviour
{
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Install(){
        if(SceneManager.GetActiveScene().name!="CoreClient")return;
        if(!Application.isBatchMode&&!System.Environment.GetCommandLineArgs().Contains("-polyCoreReference"))return;
        Application.runInBackground=true;
        new GameObject("Recorder").AddComponent<CoreCapture>();
    }
    void LateUpdate(){
        var trial=GameObject.Find("Client").GetComponent<CoreTrial>();
        if(!trial.complete&&string.IsNullOrEmpty(trial.failure)&&Time.frameCount<240)return;
        var root=new DirectoryInfo(Application.dataPath);
        while(root!=null&&root.Name!="Core.app")root=root.Parent;
        var dest=root?.Parent?.FullName;
        if(dest==null||!dest.Contains("/Collider/Builds/CoreCase-")){Application.Quit(3);return;}
        File.WriteAllText(Path.Combine(dest,"pivot.index"),trial.pivotStart.ToString());
        using(var file=new BinaryWriter(File.Create(Path.Combine(dest,"core.values")))){
            file.Write(trial.checks);
            for(int i=0;i<trial.count;i++)file.Write(trial.samples[i]);
        }
        Debug.Log("Core measurements "+trial.checks+" "+trial.count+" "+trial.complete+" "+trial.failure);
        Application.Quit(trial.complete?0:2);
    }
}
#endif
